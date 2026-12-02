// These endpoint addresses are public configuration, not credentials.
const PLATFORM_URL = "https://platform.zone01.gr";

export const MODULE_EVENT_ID = 200;

export const API_ENDPOINTS = Object.freeze({
  signin: `${PLATFORM_URL}/api/auth/signin`,
  graphql: `${PLATFORM_URL}/api/graphql-engine/v1/graphql`,
});
