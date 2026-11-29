function cssUrl(value) {
  return String(value || "").replace(/["'()\\\s]/g, (char) => encodeURIComponent(char));
}

export { cssUrl as c };
