/** An error whose message is meant for the user; the error handler sends it with this status. */
module.exports = (statusCode, message) => Object.assign(new Error(message), { statusCode, expose: true });
