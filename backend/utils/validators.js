const { body, param, query, validationResult } = require("express-validator");

function emailValidator() {
  return body("email")
    .exists({ checkFalsy: true })
    .withMessage("Email is required.")
    .bail()
    .isString()
    .withMessage("Email must be a string.")
    .bail()
    .trim()
    .isEmail()
    .withMessage("Enter a valid email address.")
    .bail()
    .customSanitizer((value) => value.toLowerCase());
}

function passwordValidator(minLength) {
  return body("password")
    .exists({ checkFalsy: true })
    .withMessage("Password is required.")
    .bail()
    .isString()
    .withMessage("Password must be a string.")
    .bail()
    .isLength({ min: minLength, max: 128 })
    .withMessage(`Password must be between ${minLength} and 128 characters.`);
}

const authValidators = {
  register: [
    body("name")
      .exists({ checkFalsy: true })
      .withMessage("Name is required.")
      .bail()
      .isString()
      .withMessage("Name must be a string.")
      .bail()
      .trim()
      .isLength({ min: 1, max: 80 })
      .withMessage("Name must be between 1 and 80 characters."),
    emailValidator(),
    passwordValidator(6),
  ],
  login: [emailValidator(), passwordValidator(1)],
};

function validateRequest(req, res, next) {
  const errors = validationResult(req);

  if (errors.isEmpty()) {
    next();
    return;
  }

  res.status(400).json({
    error: {
      code: "VALIDATION_ERROR",
      message: "Request validation failed.",
      details: errors.array({ onlyFirstError: true }).map(({ path, msg }) => ({
        field: path,
        message: msg,
      })),
    },
  });
}

const analyzerValidators = [
  body("websiteUrl")
    .exists({ checkFalsy: true })
    .withMessage("Website URL is required.")
    .bail()
    .isString()
    .withMessage("Website URL must be a string.")
    .bail()
    .trim()
    .isURL({ protocols: ["http", "https"], require_protocol: true })
    .withMessage("Website URL must be a valid HTTP or HTTPS URL."),
  body("brandName")
    .optional()
    .isString()
    .withMessage("Brand name must be a string.")
    .bail()
    .trim()
    .isLength({ max: 120 })
    .withMessage("Brand name must be 120 characters or fewer."),
  body("industry")
    .optional()
    .isString()
    .withMessage("Industry must be a string.")
    .bail()
    .trim()
    .isLength({ max: 80 })
    .withMessage("Industry must be 80 characters or fewer."),
];

const chatValidators = [
  body("brandId")
    .exists({ checkFalsy: true })
    .withMessage("Brand ID is required.")
    .bail()
    .isMongoId()
    .withMessage("Brand ID must be a valid MongoDB ObjectId."),
  body("message")
    .exists({ checkFalsy: true })
    .withMessage("Message is required.")
    .bail()
    .isString()
    .withMessage("Message must be a string.")
    .bail()
    .trim()
    .isLength({ min: 1, max: 2000 })
    .withMessage("Message must be between 1 and 2000 characters."),
];

const imageValidators = [
  body("brandId")
    .exists({ checkFalsy: true })
    .withMessage("Brand ID is required.")
    .bail()
    .isMongoId()
    .withMessage("Brand ID must be a valid MongoDB ObjectId."),
  body("prompt")
    .exists({ checkFalsy: true })
    .withMessage("Image prompt is required.")
    .bail()
    .isString()
    .withMessage("Image prompt must be a string.")
    .bail()
    .trim()
    .isLength({ min: 1, max: 1000 })
    .withMessage("Image prompt must be between 1 and 1000 characters."),
];

const listValidators = [
  query("limit")
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage("Limit must be an integer between 1 and 50.")
    .toInt(),
];

function idValidators() {
  return [
    param("id")
      .isMongoId()
      .withMessage("ID must be a valid MongoDB ObjectId."),
  ];
}

module.exports = {
  authValidators,
  analyzerValidators,
  chatValidators,
  idValidators,
  imageValidators,
  listValidators,
  validateRequest,
};
