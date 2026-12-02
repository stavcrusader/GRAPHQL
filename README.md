# Zone01 GraphQL profile

A learning project that will display an authenticated student's school data using the Zone01 GraphQL API.

## Current state

The app uses plain HTML, CSS, and JavaScript modules with no package dependencies or build step. Login accepts a username or email and password, requests a JWT using Basic authentication, then fetches the student's profile and XP data using Bearer-authenticated GraphQL queries. The profile displays user information, total XP, audit information, and two SVG charts: cumulative XP over time and XP by the project.

The JWT is kept in browser session storage so refreshes preserve login in that tab. If storage is unavailable, the app uses memory until refresh. Passwords are never stored. Logout clears the session and profile. Expired or rejected tokens return the user to login; other profile request failures offer a retry. JWT decoding only reads expiry; the school API validates authorization.

## Run locally

From the project directory, with Python 3 installed:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Keep the server running and open <http://localhost:8000> in your browser. Sign in with your Zone01 account. The Audits section displays the ratio rounded to one decimal place. Stop the server with Ctrl+C when you are done.

## Files

- `index.html`: login and profile screen structure.
- `src/styles.css`: shared styles and responsive layout.
- `src/main.js`: application entry point.
- `src/config.js`: public signin and GraphQL endpoint addresses.
- `src/api.js`: signin and GraphQL requests with error handling.
- `src/session.js`: session storage and JWT expiry reading.

## Verify authentication

Run the mocked API and session checks with Node.js 22 or later:

```sh
node --test tests/auth.test.mjs
```

In the browser, verify username login, email login, incorrect credentials, refresh, logout, and an offline profile request. These automated checks do not verify the live school service or browser CORS behavior. Use your own credentials in the local app, not in source code or chat.

## Verify GraphQL data in GraphiQL

Open [Zone01 GraphiQL](https://platform.zone01.gr/graphiql/) while signed in to the school platform. Use the query editor for GraphQL, and the **Query Variables** panel for the JSON variables. Queries run with the signed-in account's authorization, so they return that account's permitted data.

First, run a normal query to find the numeric ID for the signed-in user:

```graphql
query MyProfile {
  user {
    id
    login
    auditRatio
    totalUp
    totalDown
  }
}
```

Then use that `id` as `userId` in the Query Variables panel (replace `123` below). The app uses event `200` for the Athens Module:

```json
{
  "userId": 123,
  "eventId": 200
}
```

Run this argument-based, nested query to inspect the XP total and its source transactions:

```graphql
query CheckXP($userId: Int!, $eventId: Int!) {
  transaction_aggregate(
    where: { userId: { _eq: $userId }, type: { _eq: "xp" }, eventId: { _eq: $eventId } }
  ) {
    aggregate {
      count
      sum {
        amount
      }
    }
    nodes {
      amount
      createdAt
      object {
        name
        type
      }
    }
  }
}
```

Compare `aggregate.sum.amount` with **Total XP** and the final value on **XP over time**. The nested `object` fields show the name and type used to group chart data. To inspect only project XP, add this condition inside `where` and keep the other filters:

```graphql
object: { type: { _eq: "project" } }
```

The **XP by project** chart groups those project transactions by `object.name`, sums their `amount`, and displays the eight largest totals. When checking a bar against GraphiQL, add the amounts for rows with the same project name. If GraphiQL reports a validation error, confirm the numeric ID and that the variable type is `Int!`.

## Project checklist

- [x] Username/email login, JWT session handling, and logout.
- [x] GraphQL queries for user data and XP, including normal, argument-based, and nested queries.
- [x] Profile summary and two SVG statistics charts.
- [ ] Verify live data and chart totals using the GraphiQL instructions above.
- [ ] Check the full flow, accessibility, and mobile layout.
- [ ] Deploy the static site and verify the hosted profile.

Never commit passwords or JWTs. The addresses in `src/config.js` are public and do not grant access to user data.
