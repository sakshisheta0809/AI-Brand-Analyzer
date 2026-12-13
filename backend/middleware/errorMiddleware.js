function notFound(req, res, next) {
  const error = new Error(`Route ${req.method} ${req.originalUrl} was not found.`);
  error.statusCode = 404;
  error.code = "ROUTE_NOT_FOUND";
  next(error);
}

function errorMiddleware(error, req, res, next) {
  if (res.headersSent) {
    next(error);
    return;
  }

  const isInvalidJson = error.type === "entity.parse.failed";
  const candidateStatus = isInvalidJson ? 400 : error.statusCode || error.status;
  const status =
    Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus <= 599
      ? candidateStatus
      : 500;
  const code = isInvalidJson ? "INVALID_JSON" : error.code || "INTERNAL_SERVER_ERROR";
  const message = isInvalidJson
    ? "Request body must contain valid JSON."
    : status === 500
      ? "An unexpected server error occurred."
      : error.message;

  if (status >= 500 && !error.isOperational) {
    console.error(error);
  }

  res.status(status).json({
    error: {
      code,
      message,
    },
  });
}

module.exports = { errorMiddleware, notFound };
