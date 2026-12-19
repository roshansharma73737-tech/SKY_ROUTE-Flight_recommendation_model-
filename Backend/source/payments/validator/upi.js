const DEFAULT_PATTERN = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;

// The pattern comes from payment_methods.config (so each region can define its own)
function validateVpa(vpa, patternSource) {
  let pattern = DEFAULT_PATTERN;
  if (patternSource) {
    try {
      pattern = new RegExp(patternSource);
    } catch {
      pattern = DEFAULT_PATTERN;
    }
  }
  return typeof vpa === 'string' && pattern.test(vpa.trim());
}

module.exports = { validateVpa };