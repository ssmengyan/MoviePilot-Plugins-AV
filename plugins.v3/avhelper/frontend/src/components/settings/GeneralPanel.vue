<script setup lang="ts">
/**
 * 设置台 · 常规。
 *
 * 切到 `vue` 渲染模式后宿主不再画 `get_form()` 那套 JSON 配置表单，
 * `enabled` / `proxy` / `javdb_bin` / `data_root` 只能在设置台里改 —— 这一栏是它们唯一的入口。
 * 数据归属：宿主配置，点「保存修改」时走 `emit('save', config)`。
 */
import { enterWithoutComposition } from '../../composables/ime'
import { computed, onMounted, ref } from 'vue'
import { createJavdbAuthChecker } from '../../composables/javdbAuth'
import { epochSecondsToMs, formatMoment, type HostConfigDraft } from '../../composables/settingsModel'
import { hostToast, type PluginApi } from '../../composables/usePluginApi'

const props = withDefaults(
  defineProps<{
    config: HostConfigDraft
    enabledKnown: boolean
    api?: PluginApi | null
    toast?: unknown
  }>(),
  { api: null },
)

const emit = defineEmits<{
  /** 打补丁到宿主配置草稿（只传改动的字段）。 */
  (event: 'patch', patch: Partial<HostConfigDraft>): void
}>()

const t = hostToast(props.toast as any)
const {
  checking: authChecking,
  loggingIn: authLoggingIn,
  loginError: authLoginError,
  state: authState,
  check: checkAuth,
  login: loginJavdb,
} = createJavdbAuthChecker(() => props.api, t)

/** 账号登录表单：默认未登录/失效时展开，已登录时收起，避免界面冗长。 */
const loginFormOpen = ref(true)
const loginUser = ref('')
const loginPassword = ref('')
const showPassword = ref(false)
const autoRelogin = ref(true)
/** 命令行兜底说明的折叠状态（默认收起）。 */
const cliHintOpen = ref(false)

const canSubmitLogin = computed(
  () => !authLoggingIn.value && !!loginUser.value.trim() && !!loginPassword.value,
)

/** 已登录时表单收成一行「切换 / 重新登录账号」，点开才显示输入框。 */
const loginFormVisible = computed(
  () => loginFormOpen.value || authState.value.status !== 'valid',
)

/** 输入法组合态的 Enter 守卫（FND-009）：密码里混中文候选词时不再误提交。 */
function onLoginEnter(event: KeyboardEvent): void {
  enterWithoutComposition(event, () => void submitLogin())
}

async function submitLogin(): Promise<void> {
  if (!canSubmitLogin.value) {
    authLoginError.value = '请填写账号和密码'
    return
  }
  const res = await loginJavdb(loginUser.value, loginPassword.value, {
    autoRelogin: autoRelogin.value,
    // 上方代理刚填还没保存时，一并作为草稿代理传给后端，首次配置一次搞定
    proxy: String(props.config.proxy ?? '').trim(),
  })
  // 不管成败都立即清空密码：密码不留在内存里的输入框中
  loginPassword.value = ''
  showPassword.value = false
  if (res.ok) {
    loginFormOpen.value = false
    t.success(res.message || 'JavDB 登录成功')
  } else {
    loginFormOpen.value = true
    t.warning(res.message || '登录失败')
  }
}

/**
 * 登录态 chip 的颜色：Vuetify 只认主题色名，`default` 不是合法值（会渲染成未定义配色），
 * 未检测时不传 color，由组件自己的默认外观兜底。
 */
const authChipColor = computed(() => {
  if (authState.value.status === 'valid') return 'success'
  if (authState.value.status === 'error') return 'error'
  if (authState.value.status === 'invalid' || authState.value.status === 'unavailable') return 'warning'
  return undefined
})

const authChipText = computed(() => {
  switch (authState.value.status) {
    case 'valid':
      return '已登录'
    case 'invalid':
      return '未登录 / 已失效'
    case 'unavailable':
      return '未就绪'
    case 'error':
      return '检测失败'
    default:
      return '未检测'
  }
})

const authTimeText = computed(() => {
  const ms = epochSecondsToMs(authState.value.checkedAt)
  return ms ? formatMoment(ms) : ''
})

onMounted(() => {
  if (props.api && typeof props.api.get === 'function') {
    void checkAuth(false).then(state => {
      // 已登录时把表单收起：用户平时只需看一个 chip，需要换账号时再展开
      loginFormOpen.value = state.status !== 'valid'
    })
  }
})

function patch<K extends keyof HostConfigDraft>(key: K, value: HostConfigDraft[K]): void {
  emit('patch', { [key]: value } as Partial<HostConfigDraft>)
}
</script>

<template>
  <v-card variant="tonal" class="avh-panel">
    <v-card-item>
      <template #prepend>
        <v-icon icon="mdi-cog-outline" color="primary" />
      </template>
      <v-card-title>常规</v-card-title>
    </v-card-item>

    <v-card-text>
      <v-switch
        :model-value="props.config.enabled"
        color="primary"
        hide-details
        inset
        label="启用插件"
        class="mb-2"
        @update:model-value="(value: any) => patch('enabled', value === true)"
      />
      <p class="text-caption text-medium-emphasis mb-4">
        关闭后定时与手动订阅检查均不执行，界面仍可正常浏览。
      </p>

      <v-text-field
        :model-value="props.config.proxy"
        label="javdb 代理地址"
        placeholder="http://host:port"
        hint="留空直连"
        persistent-hint
        variant="outlined"
        density="comfortable"
        clearable
        class="mb-4"
        @update:model-value="(value: any) => patch('proxy', value ?? '')"
      />

      <v-text-field
        :model-value="props.config.javdb_bin"
        label="javdb 路径"
        placeholder="留空 = 自动下载 / 自动查找"
        hint="留空自动查找"
        persistent-hint
        variant="outlined"
        density="comfortable"
        clearable
        class="mb-4"
        @update:model-value="(value: any) => patch('javdb_bin', value ?? '')"
      />

      <v-text-field
        :model-value="props.config.data_root"
        label="数据目录"
        placeholder="留空 = MP 插件数据目录（/config/plugins/AVHelper）"
        hint="留空使用默认插件目录"
        persistent-hint
        variant="outlined"
        density="comfortable"
        clearable
        @update:model-value="(value: any) => patch('data_root', value ?? '')"
      />

      <v-divider class="my-4" />

      <div class="avh-auth">
        <div class="avh-auth__main">
          <div class="avh-auth__head">
            <span class="text-subtitle-2">JavDB 登录态</span>
            <v-chip :color="authChipColor" variant="tonal" size="x-small" label>
              {{ authChipText }}
            </v-chip>
            <span v-if="authTimeText" class="text-caption text-medium-emphasis">
              检测于 {{ authTimeText }}
            </span>
          </div>
          <div class="text-caption text-medium-emphasis mt-1">
            {{ authState.message }}
          </div>
        </div>
        <v-btn
          variant="outlined"
          size="small"
          prepend-icon="mdi-shield-check-outline"
          :loading="authChecking"
          @click="checkAuth(true)"
        >检测登录态</v-btn>
      </div>

      <v-alert
        v-if="authState.status === 'invalid'"
        type="warning"
        variant="tonal"
        density="compact"
        class="text-caption mt-3"
      >
        JavDB 登录态已失效，榜单、搜索与选种会返回鉴权错误。在下面填账号密码即可直接登录，
        不必再进容器执行命令。
        <div v-if="authState.detail" class="mt-1 text-medium-emphasis">{{ authState.detail }}</div>
      </v-alert>

      <!-- 账号登录（免命令行）：未登录/失效时展开，已登录时折叠成一行「切换账号」 -->
      <div class="avh-login mt-4">
        <div class="avh-login__head">
          <span class="text-subtitle-2">账号登录（免命令行）</span>
          <v-btn
            v-if="authState.status === 'valid' && !loginFormOpen"
            variant="text"
            size="x-small"
            prepend-icon="mdi-account-switch-outline"
            @click="loginFormOpen = true"
          >切换 / 重新登录账号</v-btn>
        </div>

        <template v-if="loginFormVisible">
          <v-text-field
            v-model="loginUser"
            label="账号 / 邮箱"
            placeholder="JavDB 账号或邮箱"
            autocomplete="username"
            variant="outlined"
            density="comfortable"
            clearable
            prepend-inner-icon="mdi-account-outline"
            class="mt-2"
            :disabled="authLoggingIn"
          />
          <v-text-field
            v-model="loginPassword"
            label="密码"
            placeholder="JavDB 密码"
            autocomplete="current-password"
            variant="outlined"
            density="comfortable"
            prepend-inner-icon="mdi-lock-outline"
            :append-inner-icon="showPassword ? 'mdi-eye-off-outline' : 'mdi-eye-outline'"
            :type="showPassword ? 'text' : 'password'"
            :disabled="authLoggingIn"
            @click:append-inner="showPassword = !showPassword"
            @keyup.enter="onLoginEnter"
          />
          <v-checkbox
            v-model="autoRelogin"
            label="Token 过期时自动重登（开启 javdb-cli auto_relogin）"
            density="compact"
            hide-details
            color="primary"
            class="mt-1"
          />
          <div class="avh-login__actions mt-3">
            <v-btn
              color="primary"
              variant="flat"
              prepend-icon="mdi-login-variant"
              :loading="authLoggingIn"
              :disabled="!canSubmitLogin"
              @click="submitLogin"
            >登录 JavDB</v-btn>
            <v-btn
              v-if="authState.status === 'valid'"
              variant="text"
              size="small"
              @click="loginFormOpen = false"
            >收起</v-btn>
          </div>
          <div class="text-caption text-medium-emphasis mt-2">
            账号密码只交给容器内的 javdb-cli 使用（写入它自己的登录目录），不会存进插件配置，
            也不会回传到浏览器。
          </div>
          <v-alert
            v-if="authLoginError"
            type="error"
            variant="tonal"
            density="compact"
            class="text-caption mt-2"
          >{{ authLoginError }}</v-alert>
        </template>

        <div class="mt-2">
          <v-btn
            variant="text"
            size="x-small"
            :prepend-icon="cliHintOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'"
            @click="cliHintOpen = !cliHintOpen"
          >命令行登录（兜底）</v-btn>
          <div v-if="cliHintOpen" class="text-caption text-medium-emphasis mt-1">
            账号登录不可用时，仍可在容器内执行
            <code>javdb auth login</code> 完成登录，完成后点上方「检测登录态」。
          </div>
        </div>
      </div>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.avh-panel {
  margin-bottom: 12px;
}

.avh-auth {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.avh-auth__main {
  flex: 1 1 260px;
  min-width: 0;
}

.avh-auth__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.avh-login__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.avh-login__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
</style>
