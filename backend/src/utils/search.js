/** Escapes a text so a regular expression matches it literally ("(" , "." , "*" ...). */
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Filter condition: the field contains what the user typed (plain text, any case, outer spaces ignored). */
const containsText = (text) => ({ $regex: escapeRegex(String(text).trim()), $options: 'i' });

module.exports = { escapeRegex, containsText };
