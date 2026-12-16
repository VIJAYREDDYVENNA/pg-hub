const fs = require('fs');

/**
 * app.json plus what depends on the machine. The Firebase file (needed for Android push) is never committed:
 * EAS provides its path in GOOGLE_SERVICES_JSON, or put google-services.json in this folder.
 */
module.exports = ({ config }) => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON
    || (fs.existsSync(`${__dirname}/google-services.json`) ? './google-services.json' : undefined);
  return { ...config, android: { ...config.android, ...(googleServicesFile && { googleServicesFile }) } };
};
