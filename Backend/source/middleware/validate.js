const { HttpError } = require('./error_handler');

// Usage: validate(joiSchema, 'body' | 'query' | 'params')
const validate = (schema, source = 'body') => (req, res, next) => {
  const { value, error } = schema.validate(req[source], {
    abortEarly: false,
    stripUnknown: true,
    convert: true,
  });
  if (error) {
    const details = error.details.map((d) => d.message.replace(/"/g, ''));
    return next(new HttpError(400, 'Validation failed', details));
  }
  req[source] = value;
  return next();
};

module.exports = { validate };