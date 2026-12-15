<script setup lang="ts">
/**
 * 设置台 · 常规。
 *
 * 切到 `vue` 渲染模式后宿主不再画 `get_form()` 那套 JSON 配置表单，
 * `enabled` / `proxy` / `javdb_bin` / `data_root` 只能在设置台里改 —— 这一栏是它们唯一的入口。
 * 数据归属：宿主配置，点「保存修改」时走 `emit('save', config)`。
 */
import { enterWithoutComposition } from '../../composables/ime'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createJavdbAuthChecker, webCaptchaText } from '../../composables/javdbAuth'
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
  captchaKey: authCaptchaKey,
  webCaptcha,
  captchaImage: authCaptchaImage,
  captchaExpiresAt: authCaptchaExpiresAt,
  captchaLoading: authCaptchaLoading,
  captchaError: authCaptchaError,
  check: checkAuth,
  login: loginJavdb,
  importToken: importJavdbToken,
  fetchCaptcha: fetchJavdbCaptcha,
  clearCaptcha: clearJavdbCaptcha,
} = createJavdbAuthChecker(() => props.api, t)

/** 账号登录表单：默认未登录/失效时展开，已登录时收起，避免界面冗长。 */
const loginFormOpen = ref(true)
const loginUser = ref('')
const loginPassword = ref('')
const showPassword = ref(false)
/**
 * 是否顺手打开 javdb-cli 的 `auto_relogin`。**默认关**：
 * token 被吊销时 CLI 会拿存着的密码去重登 → 撞图形验证码 → 连「匿名降级」这条退路也一起去掉。
 * 已保存的显式值不迁移（这里只管下一次登录写什么）。
 */
const autoRelogin = ref(false)
/** 用户看图填的验证码。 */
const captchaCode = ref('')
const loginMode = ref<'web' | 'app' | 'cli'>('web')
const loginMethods = [
  { title: '官网验证码', value: 'web' },
  { title: 'App 验证码', value: 'app' },
  { title: '命令行登录（高级）', value: 'cli' },
]
const cliMode = computed(() => loginMode.value === 'cli')
/** 「高级：粘贴 token 导入」折叠区。 */
const tokenOpen = ref(false)
const tokenInput = ref('')
/** 倒计时用：只在手里有验证码时每秒跳一下。 */
const now = ref(Date.now())
let ticker: ReturnType<typeof setInterval> | null = null

// 取图可能在两次计时之间完成，立即校准，避免新图多显示一秒。
watch(authCaptchaExpiresAt, () => { now.value = Date.now() }, { flush: 'sync' })

const captchaRemaining = computed(() => {
  const left = authCaptchaExpiresAt.value - now.value
  return left > 0 ? Math.ceil(left / 1000) : 0
})

/** `过期` 只看手里真的有一张图：没图时不能因为 `expiresAt` 是 0 就说“已过期”。 */
const captchaExpired = computed(
  () => !!authCaptchaImage.value && authCaptchaExpiresAt.value > 0 && captchaRemaining.value <= 0,
)

const captchaCountdown = computed(() => {
  const left = captchaRemaining.value
  if (left <= 0) return ''
  const minutes = Math.floor(left / 60)
  const seconds = left % 60
  return `${minutes}:${String(seconds).padStart(2, '0')} 后需换图`
})

const canSubmitLogin = computed(() => {
  if (authLoggingIn.value || !loginUser.value.trim() || !loginPassword.value) return false
  if (cliMode.value) return true
  return !authCaptchaLoading.value && !!authCaptchaKey.value && !!authCaptchaImage.value
    && !captchaExpired.value && !!captchaCode.value.trim()
})

/** 已登录时表单收成一行「切换 / 重新登录账号」，点开才显示输入框。 */
const loginFormVisible = computed(
  () => loginFormOpen.value || authState.value.status !== 'valid',
)

/** 输入法组合态的 Enter 守卫（FND-009）：密码里混中文候选词时不再误提交。 */
function onLoginEnter(event: KeyboardEvent): void {
  enterWithoutComposition(event, () => void submitLogin())
}

async function refreshCaptcha(): Promise<void> {
  if (authLoggingIn.value || authCaptchaLoading.value) return
  clearJavdbCaptcha()
  captchaCode.value = ''
  if (loginMode.value !== 'cli') await fetchJavdbCaptcha(String(props.config.proxy ?? '').trim(), loginMode.value)
}

watch(loginMode, () => {
  authLoginError.value = ''
  void refreshCaptcha()
})

watch(() => props.config.proxy, () => {
  // 取图和登录必须走同一代理。输入代理时不逐字发请求。
  clearJavdbCaptcha()
  captchaCode.value = ''
})

/** 展开账号表单（已登录时的「切换账号」入口）：顺手取一张新图。 */
async function openLoginForm(): Promise<void> {
  loginFormOpen.value = true
  if (!cliMode.value && (!authCaptchaImage.value || captchaExpired.value)) await refreshCaptcha()
}

async function submitLogin(): Promise<void> {
  if (authLoggingIn.value) return
  // 后台标签页的计时器可能被暂停，提交前按当前时间复核。
  now.value = Date.now()
  if (!loginUser.value.trim() || !loginPassword.value) {
    authLoginError.value = '请填写账号和密码'
    return
  }
  const withCaptcha = !cliMode.value
  if (withCaptcha && (!authCaptchaImage.value || !authCaptchaKey.value || authCaptchaLoading.value || captchaExpired.value)) {
    authLoginError.value = '请先获取有效的验证码图片。'
    return
  }
  if (withCaptcha && !captchaCode.value.trim()) {
    authLoginError.value = '请输入图片上的验证码（看不清就点「换一张」）'
    return
  }
  const res = await loginJavdb(loginUser.value, loginPassword.value, {
    autoRelogin: withCaptcha && webCaptcha.value ? undefined : autoRelogin.value,
    // 上方代理刚填还没保存时，一并作为草稿代理传给后端，首次配置一次搞定
    proxy: String(props.config.proxy ?? '').trim(),
    ...(withCaptcha
      ? { captchaKey: authCaptchaKey.value, captcha: captchaCode.value.trim() }
      : {}),
  })
  // 不管成败都立即清空密码：密码不留在内存里的输入框中
  loginPassword.value = ''
  showPassword.value = false
  if (res.ok) {
    clearJavdbCaptcha()
    captchaCode.value = ''
    loginFormOpen.value = false
    t.success(res.message || 'JavDB 登录成功')
    return
  }
  loginFormOpen.value = true
  t.warning(res.message || '登录失败')
  // 每张验证码只提交一次。网络异常或限流时保留错误，等待用户主动取图。
  if (!cliMode.value && res.reason !== 'invalid_input' && res.reason !== 'busy') {
    clearJavdbCaptcha()
    captchaCode.value = ''
    if (['invalid_captcha', 'session_expired', 'bad_credentials', 'login_failed'].includes(res.reason)) await refreshCaptcha()
  }
}

async function submitToken(): Promise<void> {
  const value = tokenInput.value.trim()
  if (!value) {
    authLoginError.value = '请粘贴 JavDB 登录 token'
    return
  }
  const res = await importJavdbToken(value, String(props.config.proxy ?? '').trim())
  // token 是密文，不在任何输入框里多留一拍
  tokenInput.value = ''
  if (res.ok) {
    tokenOpen.value = false
    loginFormOpen.value = false
    t.success(res.message || 'JavDB 登录成功')
    return
  }
  t.warning(res.message || '导入失败')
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

const authAccountText = computed(() => authState.value.account || loginUser.value.trim())

onMounted(() => {
  ticker = setInterval(() => {
    now.value = Date.now()
  }, 1000)
  if (props.api && typeof props.api.get === 'function') {
    void checkAuth(false).then(state => {
      // 已登录时把表单收起：用户平时只需看一个 chip，需要换账号时再展开
      loginFormOpen.value = state.status !== 'valid'
      if (loginFormOpen.value && !authCaptchaImage.value) void refreshCaptcha()
    })
  }
})

onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker)
  ticker = null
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
            <span v-if="authState.status === 'valid' && authAccountText" class="text-caption text-medium-emphasis">
              账号 {{ authAccountText }}
            </span>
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
        部分榜单和搜索需要登录。请在下方填写账号、密码和图片中的验证码。
        <div v-if="authState.detail" class="mt-1 text-medium-emphasis">{{ authState.detail }}</div>
      </v-alert>

      <!-- 登录：图形验证码（主路）+ 命令行与粘贴 token（回退） -->
      <div class="avh-login mt-4">
        <div class="avh-login__head">
          <span class="text-subtitle-2">登录 JavDB</span>
          <v-btn
            v-if="authState.status === 'valid' && !loginFormOpen"
            variant="text"
            size="x-small"
            prepend-icon="mdi-account-switch-outline"
            @click="openLoginForm"
          >切换 / 重新登录账号</v-btn>
        </div>

        <template v-if="loginFormVisible">
          <v-select
            v-model="loginMode"
            :items="loginMethods"
            label="登录方式"
            variant="outlined"
            density="compact"
            hide-details
            class="mt-2"
            :disabled="authLoggingIn || authCaptchaLoading"
          />

          <!-- 图片与登录请求必须使用同一条登录流程。 -->
          <div v-if="!cliMode" class="avh-captcha mt-2">
            <div class="avh-captcha__frame">
              <img
                v-if="authCaptchaImage"
                :src="authCaptchaImage"
                alt="JavDB 登录验证码"
                class="avh-captcha__img"
                title="点图也能换一张"
                @click="refreshCaptcha"
              >
              <div v-else class="avh-captcha__empty text-caption text-medium-emphasis">
                {{ authCaptchaLoading ? '正在取验证码…' : '请获取验证码' }}
              </div>
            </div>
            <div class="avh-captcha__side">
              <v-text-field
                :model-value="captchaCode"
                @update:model-value="(value: string | null) => captchaCode = webCaptcha ? webCaptchaText(value || '') : value || ''"
                label="验证码"
                placeholder="请输入图片中的字符"
                :maxlength="webCaptcha ? 5 : 8"
                autocapitalize="off"
                spellcheck="false"
                autocomplete="off"
                variant="outlined"
                density="comfortable"
                prepend-inner-icon="mdi-image-text"
                :disabled="authLoggingIn || !authCaptchaImage || captchaExpired"
                @keyup.enter="onLoginEnter"
              />
              <div class="avh-login__actions">
                <v-btn
                  variant="text"
                  size="small"
                  prepend-icon="mdi-refresh"
                  :loading="authCaptchaLoading"
                  :disabled="authLoggingIn"
                  @click="refreshCaptcha"
                >{{ authCaptchaImage ? '换一张' : '获取验证码' }}</v-btn>
                <span v-if="captchaExpired" class="text-caption text-warning">已过期，点「换一张」</span>
                <span v-else-if="captchaCountdown" class="text-caption text-medium-emphasis">{{ captchaCountdown }}</span>
              </div>
            </div>
          </div>
          <p v-if="loginMode === 'web'" class="text-caption text-medium-emphasis mt-2">
            登录后使用官网账号读取榜单、搜索和详情。仅保存网页会话，保留原 App 登录文件。
          </p>
          <p v-else-if="cliMode" class="text-caption text-medium-emphasis mt-2">
            命令行登录不支持在此填写验证码。App 要求升级时请选择官网验证码。
          </p>
          <v-alert
            v-if="authCaptchaError && !cliMode"
            type="warning"
            variant="tonal"
            density="compact"
            class="text-caption mt-2"
          >{{ authCaptchaError }}</v-alert>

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
            v-if="loginMode !== 'web'"
            v-model="autoRelogin"
            label="Token 过期时自动重登（开启 javdb-cli auto_relogin）"
            density="compact"
            hide-details
            color="primary"
            class="mt-1"
            :disabled="authLoggingIn"
          />
          <div v-if="loginMode !== 'web'" class="text-caption text-medium-emphasis">
            默认关闭。需要验证码时，请手动登录。
          </div>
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
            密码仅用于所选登录流程。App 登录使用 javdb-cli 凭据文件，网页登录不保存密码。
          </div>
          <v-alert
            v-if="authLoginError"
            type="error"
            variant="tonal"
            density="compact"
            class="text-caption mt-2"
          >{{ authLoginError }}</v-alert>
        </template>

        <div class="avh-login__actions mt-2">
          <v-btn
            variant="text"
            size="x-small"
            :prepend-icon="tokenOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'"
            @click="tokenOpen = !tokenOpen"
          >高级：粘贴 token 导入</v-btn>
        </div>

        <div v-if="tokenOpen" class="avh-login__advanced mt-2">
          <v-textarea
            v-model="tokenInput"
            label="JavDB token"
            placeholder="粘贴 auth.json 里的 token（JWT）"
            rows="2"
            auto-grow
            variant="outlined"
            density="comfortable"
            :disabled="authLoggingIn"
          />
          <div class="avh-login__actions">
            <v-btn
              size="small"
              variant="flat"
              prepend-icon="mdi-content-save-outline"
              :loading="authLoggingIn"
              :disabled="!tokenInput.trim()"
              @click="submitToken"
            >导入 token</v-btn>
          </div>
          <div class="text-caption text-medium-emphasis mt-1">
            一般用不到。导入后会立刻跑一次 <code>javdb auth check</code> 复核，失败会把登录态还原成导入前的样子。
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

.avh-captcha {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}

.avh-captcha__frame {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 200px;
  min-height: 70px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 4px;
  overflow: hidden;
}

.avh-captcha__img {
  display: block;
  width: 200px;
  height: 70px;
  cursor: pointer;
  image-rendering: auto;
}

.avh-captcha__empty {
  padding: 8px;
  text-align: center;
}

.avh-captcha__side {
  flex: 1 1 200px;
  min-width: 0;
}

.avh-login__advanced {
  padding-top: 4px;
}
</style>
