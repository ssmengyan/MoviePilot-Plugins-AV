/**
 * 演员名称展示判据（`splitActorName`）：主位 `zh || name`，辅位仅在与原名不同时取原名。
 *
 * 这条判据决定「同一张演员卡会不会上下印两行一样的名字」，三个显示点共用它，
 * 所以用例同时锁住空值、纯空白、汉字艺名同名与中英混排四种输入。
 */
import { describe, expect, it } from 'vitest'
import { splitActorName } from '../src/composables/actorName'

describe('splitActorName', () => {
  it('有中文名且与原名不同：主位中文名，辅位原名', () => {
    expect(splitActorName('三上悠亜', '三上悠亚')).toEqual({ primary: '三上悠亚', secondary: '三上悠亜' })
  })

  it('汉字艺名同名：只保留主位，辅位为空串', () => {
    expect(splitActorName('河北彩花', '河北彩花')).toEqual({ primary: '河北彩花', secondary: '' })
    expect(splitActorName('石川澪', '石川澪')).toEqual({ primary: '石川澪', secondary: '' })
  })

  it('同名但首尾空白不同：按同名处理，不重复渲染', () => {
    expect(splitActorName(' 河北彩花 ', '河北彩花')).toEqual({ primary: '河北彩花', secondary: '' })
  })

  it('没有中文名：主位原名，辅位为空串', () => {
    expect(splitActorName('三上悠亜', '')).toEqual({ primary: '三上悠亜', secondary: '' })
    expect(splitActorName('三上悠亜', '   ')).toEqual({ primary: '三上悠亜', secondary: '' })
    expect(splitActorName('三上悠亜', null)).toEqual({ primary: '三上悠亜', secondary: '' })
  })

  it('缺字段与非字符串输入不抛错', () => {
    expect(splitActorName(undefined, undefined)).toEqual({ primary: '', secondary: '' })
    expect(splitActorName(0, 0)).toEqual({ primary: '0', secondary: '' })
  })
})
