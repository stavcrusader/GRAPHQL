import { API_ENDPOINTS, MODULE_EVENT_ID } from "./config.js";

export class AuthenticationError extends Error {}

async function request(url, options) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error("Unable to reach the school platform. Check your connection and try again.");
  }
  if (response.status === 401 || response.status === 403) {
    throw new AuthenticationError("Your session has expired. Please sign in again.");
  }
  if (!response.ok) throw new Error("The school platform could not complete the request. Please try again.");
  try {
    return await response.json();
  } catch {
    throw new Error("The school platform returned an unexpected response. Please try again.");
  }
}

export async function signIn(identifier, password) {
  const bytes = new TextEncoder().encode(`${identifier}:${password}`);
  const credentials = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
  let token;
  try {
    token = await request(API_ENDPOINTS.signin, {
      method: "POST",
      headers: { Authorization: `Basic ${credentials}` },
    });
  } catch (error) {
    if (error instanceof AuthenticationError) throw new AuthenticationError("Incorrect username/email or password.");
    throw error;
  }
  if (typeof token !== "string" || token.split(".").length !== 3) {
    throw new Error("Sign in did not return a valid session. Please try again.");
  }
  return token;
}

export async function graphql(token, query, variables = {}) {
  const result = await request(API_ENDPOINTS.graphql, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  if (Array.isArray(result?.errors) && result.errors.length) {
    const authCodes = ["invalid-jwt", "jwt-expired", "invalid-headers", "access-denied"];
    if (result.errors.some((error) => authCodes.includes(error.extensions?.code))) {
      throw new AuthenticationError("Your session is no longer valid. Please sign in again.");
    }
    throw new Error("Unable to load your profile. Please try again.");
  }
  if (!result?.data) throw new Error("The school platform returned no profile data.");
  return result.data;
}

export async function fetchUser(token) {
  const data = await graphql(token, "query MyProfile { user { id login auditRatio totalUp totalDown } }");
  const user = data.user?.[0];
  if (!user || typeof user.login !== "string" || user.id == null) throw new Error("No user profile was found for this account.");
  return user;
}

export async function fetchTotalXP(token, userId) {
  const data = await graphql(
    token,
    `query TotalXP($userId: Int!, $eventId: Int!) {
      transaction_aggregate(
        where: { userId: { _eq: $userId }, type: { _eq: "xp" }, eventId: { _eq: $eventId } }
      ) {
        aggregate {
          sum {
            amount
          }
        }
      }
    }`,
    { userId, eventId: MODULE_EVENT_ID },
  );

  return data.transaction_aggregate?.aggregate?.sum?.amount ?? 0;
}

export async function fetchXPTransactions(token, userId) {
  const data = await graphql(
    token,
    `query XPTransactions($userId: Int!, $eventId: Int!) {
      transaction(
        where: { userId: { _eq: $userId }, type: { _eq: "xp" }, eventId: { _eq: $eventId } }
        order_by: { createdAt: asc }
      ) {
        amount
        createdAt
        object {
          name
          type
        }
      }
    }`,
    { userId, eventId: MODULE_EVENT_ID },
  );

  return data.transaction;
}
