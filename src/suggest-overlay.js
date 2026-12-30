/**
 * 各类联想/下拉浮层的轻量登记表：同一时间只让一种浮层打开。
 * 三种浮层（出处联想 source、原典表单的值建议 value、自定义下拉 picker）各自在模块加载时登记一个
 * “关闭当前打开实例”的函数；打开自己前先关闭其它种类，避免合成点击或脚本操作时叠着两个面板。
 */
const closers = new Map();

export function setOverlayCloser(kind, closer) {
  closers.set(kind, closer);
}

export function closeOtherOverlays(kind) {
  for (const [name, closer] of closers) {
    if (name === kind) continue;
    try {
      if (typeof closer === 'function') closer();
    } catch {
      // 关闭旧浮层失败不应影响新浮层打开
    }
  }
}
