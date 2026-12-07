function prefersReducedMotion() {
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  } catch {
    return false;
  }
}
function scrollBehavior() {
  return prefersReducedMotion() ? "auto" : "smooth";
}
function accessibleLabel(...parts) {
  return parts.map((part) => String(part ?? "").trim()).filter(Boolean).join(" · ");
}

export { accessibleLabel as a, scrollBehavior as s };
