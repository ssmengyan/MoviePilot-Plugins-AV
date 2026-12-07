function isComposing(event) {
  if (!event) return false;
  return event.isComposing === true || event.keyCode === 229;
}
function isPlainEnter(event) {
  if (!event || isComposing(event)) return false;
  return event.key === "Enter" || event.keyCode === 13;
}
function enterWithoutComposition(event, run) {
  if (!isPlainEnter(event)) return;
  run();
}

export { enterWithoutComposition as e };
