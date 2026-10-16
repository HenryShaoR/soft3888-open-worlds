# OpenWorld API Documentation

Comprehensive API reference and integration guide for the OpenWorld backend service.

---

## Table of Contents

- [Overview & Architecture](#overview--architecture)
  - [Base URLs](#base-urls)
  - [Authentication & Sessions](#authentication--sessions)
  - [Global Conventions](#global-conventions)
  - [Rate Limiting](#rate-limiting)
  - [Common Data Models](#common-data-models)
- [Quick Reference](#quick-reference)
- [System & Health](#system--health)
  - [`GET /health`](#get-health)
- [Authentication](#authentication)
  - [`POST /send-code`](#post-send-code)
  - [`POST /verify-code`](#post-verify-code)
  - [`POST /register`](#post-register)
  - [`POST /login`](#post-login)
  - [`GET /logout`](#get-logout)
  - [`POST /reset-password`](#post-reset-password)
- [Users](#users)
  - [`GET /users/me`](#get-usersme)
  - [`PATCH /users/me`](#patch-usersme)
  - [`GET /users/{user_id}`](#get-usersuser_id)
- [Worlds](#worlds)
  - [`POST /worlds/new`](#post-worldsnew)
  - [`GET /worlds`](#get-worlds)
  - [`GET /worlds/{world_id}`](#get-worldsworld_id)
  - [`GET /worlds/{world_id}/versions`](#get-worldsworld_idversions)
  - [`PATCH /worlds/{world_id}`](#patch-worldsworld_id)
  - [`DELETE /worlds/{world_id}`](#delete-worldsworld_id)
  - [`POST /worlds/{world_id}/like`](#post-worldsworld_idlike)
  - [`POST /worlds/{world_id}/revert`](#post-worldsworld_idrevert)
  - [`GET /worlds/{world_id}/access`](#get-worldsworld_idaccess)
  - [`POST /worlds/{world_id}/access`](#post-worldsworld_idaccess)
  - [`DELETE /worlds/{world_id}/access/{target_user_id}`](#delete-worldsworld_idaccesstarget_user_id)
- [Entities](#entities)
  - [`POST /worlds/{world_id}/entities`](#post-worldsworld_identities)
  - [`GET /worlds/{world_id}/entities`](#get-worldsworld_identities)
  - [`GET /worlds/{world_id}/entities/{entity_id}`](#get-worldsworld_identitiesentity_id)
  - [`GET /worlds/{world_id}/entities/{entity_id}/versions`](#get-worldsworld_identitiesentity_idversions)
  - [`PATCH /worlds/{world_id}/entities/{entity_id}`](#patch-worldsworld_identitiesentity_id)
  - [`DELETE /worlds/{world_id}/entities/{entity_id}`](#delete-worldsworld_identitiesentity_id)
- [Entity Relations](#entity-relations)
  - [`GET /worlds/{world_id}/entities/{entity_id}/relations`](#get-worldsworld_identitiesentity_idrelations)
  - [`GET /worlds/{world_id}/relations`](#get-worldsworld_idrelations)
  - [`POST /worlds/{world_id}/relations`](#post-worldsworld_idrelations)
- [Notifications](#notifications)
  - [`GET /notifications/unread-count`](#get-notificationsunread-count)
  - [`GET /notifications`](#get-notifications)
  - [`POST /notifications/{notification_id}/accept`](#post-notificationsnotification_idaccept)
  - [`POST /notifications/{notification_id}/decline`](#post-notificationsnotification_iddecline)
  - [`POST /notifications/{notification_id}/read`](#post-notificationsnotification_idread)
  - [`POST /notifications/read-all`](#post-notificationsread-all)
- [Images & Media Storage](#images--media-storage)
  - [`POST /images/upload`](#post-imagesupload)
- [Middleware & Decorators](#middleware--decorators)

  - [`enforce_ip_rate_limit`](#enforce_ip_rate_limit)
  - [`consume_email_rate_limit`](#consume_email_rate_limit)
  - [`require_session`](#require_session)
  - [`log_endpoint`](#log_endpoint)

---

## Overview & Architecture

### Base URLs

| Environment | Base URL |
| :--- | :--- |
| **Local Development** | `http://localhost:8000` or `http://127.0.0.1:8000` |
| **Frontend Dev Server** | `http://localhost:5173` |

### Authentication & Sessions

- **Mechanism**: Cookie-based session authentication backed by Redis.
- **Session Cookie**:
  - Name: `access_token`
  - Attributes: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` (when HTTPS enabled).
  - Lifetime: **3600 seconds (1 hour)** with sliding expiration (extended on each authenticated request).
- **CORS Requirements**: Cross-origin API calls from the frontend must set `credentials: "include"` (Fetch API) or `withCredentials: true` (Axios) so the session cookie is transmitted.

### Global Conventions

- **Request Body**: JSON (`Content-Type: application/json`) unless specified otherwise (e.g. `multipart/form-data` for image uploads).
- **Date & Time**: Formatted as ISO 8601 strings (`YYYY-MM-DDTHH:MM:SS.mmmmmmZ`) in UTC.
- **Error Responses**: Return standardized JSON objects with appropriate HTTP status codes (4xx/5xx).

### Rate Limiting

Rate-limit counters are stored in Redis using fixed expiry windows. Configuration is read from backend environment variables when the application starts.

| Scope | Environment Variables | Default | Behaviour |
| :--- | :--- | :--- | :--- |
| **Client IP** | `IP_RATE_LIMIT_REQUESTS`, `IP_RATE_LIMIT_WINDOW_SECONDS` | 100 requests per 60 seconds | Requests from the same IP share one counter across all registered API endpoints. |
| **Verification email** | `EMAIL_RATE_LIMIT_REQUESTS`, `EMAIL_RATE_LIMIT_WINDOW_SECONDS` | 5 requests per 3600 seconds | Eligible `/send-code` requests to the same normalized email address share one counter, including requests from different IP addresses and for different code purposes. |

The IP limit applies before endpoint logic runs. When it is exceeded, any endpoint can return:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 37
RateLimit-Limit: 100
RateLimit-Remaining: 0
```

```typescript
{
  detail: "Too many requests from this IP address"
}
```

`Retry-After` is the number of seconds remaining in the current Redis window. Counters reset automatically when that window expires.

---

## Common Data Models

```typescript
// User Profile Object
interface User {
  user_id: number;
  username: string;
  email: string;
  phone: string | null;
  dob: string | null;           // YYYY-MM-DD
  first_name: string | null;
  last_name: string | null;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

// World Object (Single Entity / Snapshot at Version)
interface World {
  world_id: number;
  creator_id: number;
  creator_username?: string;
  views: number;
  likes: number;
  is_liked: boolean;
  created_at: string;
  updated_at: string;

  // Versioned Content (from versions & worlds_blobs)
  version: number;               // Version ID
  version_name: string;          // e.g. "v1.0"
  version_notes?: string | null; // Version changelog notes
  version_edited_at?: string;    // Timestamp of version
  version_edited_by?: number;    // User ID who authored the version
  name: string;
  description: string;           // Markdown formatted text
  genre: string;
  tags: string[];                // List of tag strings
  image_hash: string | null;     // Content-addressable image hash
  image_url: string | null;      // Resolved image URL (presigned S3 or external URL)
  s3_key?: string | null;        // S3 object key (e.g. "images/<hash>.webp") when stored in S3
  is_private: boolean;
}

// World Summary Object (Search / List Result with Aggregates)
interface WorldSummary {
  world_id: number;
  creator_id: number;
  username: string;            // Creator's username
  name: string;
  description: string;         // Markdown formatted text
  tags: string[];              // List of tag strings
  genre: string;
  image_hash: string | null;   // Image hash
  image_url: string | null;    // Presigned S3 URL or external image link
  s3_key?: string | null;      // S3 object key when stored in S3
  is_private: boolean;
  created_at: string;
  updated_at: string;
  views: number;
  likes: number;               // Total like count
  is_liked: boolean;
  version: number;             // Latest version ID
  version_name: string | null; // Latest version label (e.g. "v1.0")
  relevance: number;           // Search match score (0.0 to 1.0)
}

// Entity / Codex Entry Object
interface Entity {
  entity_id: number;
  world_id: number;
  name: string;
  description: string;          // Markdown formatted text
  tags: string[];               // List of tag strings
  entity_type: string;          // e.g. "character", "location", "faction"
  glyph_shape: string | null;   // Knowledge graph node shape; null follows the entity type
  glyph_color: number | null;   // RGB; null follows the entity type
  is_active: boolean;
  images: Array<{
    image_hash: string;
    image_url: string;
    s3_key?: string | null;
    caption: string | null;
    alt: string | null;
  }>;
  creator_id?: number | null;        // User ID of author who wrote this version
  creator_username?: string | null;  // Username of author
  blob_version?: number;             // Version ID where this content was last revised
  created_at: string;
  updated_at: string;
}

// Verification Code Purpose
type CodePurpose = "register" | "reset";

// Notification Object
interface Notification {
  notification_id: number;
  type: string;                  // e.g. "share_invite"
  payload: {
    world_id?: number;
    world_name?: string;
    role?: "collaborator" | "viewer";
    invited_by?: string;
    invited_by_id?: number;
    [key: string]: any;
  };
  is_read: boolean;
  is_actioned: boolean;
  created_at: string;
}

// World Access Members & Pending Invitations
interface WorldAccessMember {
  user_id: number;
  username: string;
  role: "collaborator" | "viewer";
}

interface WorldAccessPending {
  notification_id: number;
  role: "collaborator" | "viewer";
  user_id: number;
  username: string;
  created_at: string;
}
```

---

## Quick Reference

| Category | Method | Endpoint | Auth Required | Description |
| :--- | :--- | :--- | :---: | :--- |
| **System** | `GET` | [`/health`](#get-health) | No | Check API, Redis, and Database health status |
| **Auth** | `POST` | [`/send-code`](#post-send-code) | No | Send 6-digit email verification code |
| **Auth** | `POST` | [`/verify-code`](#post-verify-code) | No | Validate verification code without consuming it |
| **Auth** | `POST` | [`/register`](#post-register) | No | Register a new user account |
| **Auth** | `POST` | [`/login`](#post-login) | No | Log in and obtain session cookie |
| **Auth** | `GET` | [`/logout`](#get-logout) | Cookie | Invalidate session and clear cookie |
| **Auth** | `POST` | [`/reset-password`](#post-reset-password) | No | Reset password using email verification code |
| **Users** | `GET` | [`/users/me`](#get-usersme) | **Yes** | Fetch profile of the logged-in user |
| **Users** | `PATCH` | [`/users/me`](#patch-usersme) | **Yes** | Update the logged-in user's editable profile fields |
| **Users** | `GET` | [`/users/{user_id}`](#get-usersuser_id) | **Yes** | Fetch a creator's public profile and their visible-world totals |
| **Worlds** | `POST` | [`/worlds/new`](#post-worldsnew) | **Yes** | Create a new world |
| **Worlds** | `GET` | [`/worlds`](#get-worlds) | **Yes** | Query and filter worlds (keyword, tags, genre, sort, pagination) |
| **Worlds** | `GET` | [`/worlds/{world_id}`](#get-worldsworld_id) | **Yes** | Get world details by ID |
| **Worlds** | `GET` | [`/worlds/{world_id}/versions`](#get-worldsworld_idversions) | **Yes** | Fetch full chronological version and changelog history for a world |
| **Worlds** | `PATCH` | [`/worlds/{world_id}`](#patch-worldsworld_id) | **Yes** | Partially update an existing world (creator only) |
| **Worlds** | `DELETE` | [`/worlds/{world_id}`](#delete-worldsworld_id) | **Yes** | Permanently delete a world (creator only) |
| **Worlds** | `POST` | [`/worlds/{world_id}/like`](#post-worldsworld_idlike) | **Yes** | Toggle favorite/liked status for a world |
| **Worlds** | `POST` | [`/worlds/{world_id}/revert`](#post-worldsworld_idrevert) | **Yes** | Revert world to a historical version by adding a new version |
| **Worlds** | `GET` | [`/worlds/{world_id}/access`](#get-worldsworld_idaccess) | **Yes** | List collaborators, viewers, and pending invites (owner only) |
| **Worlds** | `POST` | [`/worlds/{world_id}/access`](#post-worldsworld_idaccess) | **Yes** | Share world access with another user by username |
| **Worlds** | `DELETE` | [`/worlds/{world_id}/access/{target_user_id}`](#delete-worldsworld_idaccesstarget_user_id) | **Yes** | Revoke collaborator or viewer access (owner only) |
| **Entities** | `POST` | [`/worlds/{world_id}/entities`](#post-worldsworld_identities) | **Yes** | Add a codex entry to a world |
| **Entities** | `GET` | [`/worlds/{world_id}/entities`](#get-worldsworld_identities) | **Yes** | List a world's entries, filterable by type |
| **Entities** | `GET` | [`/worlds/{world_id}/entities/{entity_id}`](#get-worldsworld_identitiesentity_id) | **Yes** | Fetch one entry, optionally as of a past version |
| **Entities** | `GET` | [`/worlds/{world_id}/entities/{entity_id}/versions`](#get-worldsworld_identitiesentity_idversions) | **Yes** | Fetch chronological version history of modifications to an entity |
| **Entities** | `PATCH` | [`/worlds/{world_id}/entities/{entity_id}`](#patch-worldsworld_identitiesentity_id) | **Yes** | Edit an entry (creator or collaborators) |
| **Entities** | `DELETE` | [`/worlds/{world_id}/entities/{entity_id}`](#delete-worldsworld_identitiesentity_id) | **Yes** | Soft-delete an entry from the current version |
| **Notifications** | `GET` | [`/notifications/unread-count`](#get-notificationsunread-count) | **Yes** | Get count of unread notifications |
| **Notifications** | `GET` | [`/notifications`](#get-notifications) | **Yes** | List user's notifications (paginated) |
| **Notifications** | `POST` | [`/notifications/{notification_id}/accept`](#post-notificationsnotification_idaccept) | **Yes** | Accept a share invite notification |
| **Notifications** | `POST` | [`/notifications/{notification_id}/decline`](#post-notificationsnotification_iddecline) | **Yes** | Decline a share invite notification |
| **Notifications** | `POST` | [`/notifications/{notification_id}/read`](#post-notificationsnotification_idread) | **Yes** | Mark a single notification as read |
| **Notifications** | `POST` | [`/notifications/read-all`](#post-notificationsread-all) | **Yes** | Mark all notifications as read |

---

## System & Health

### `GET /health`

Checks the connectivity of all core backend dependencies (PostgreSQL database & Redis server).

- **Authentication**: None
- **Request Parameters**: None

#### Responses

- **`200 OK`**: Service is running and dependencies are reachable.
  ```typescript
  {
    status: "OK",
    redis: true,
    database: true
  }
  ```

---

## Authentication

### `POST /send-code`

Generates and sends a 6-digit OTP verification code to the specified email address. Implements both a short resend cooldown and a longer fixed-window email request limit. Codes expire in 5 minutes (300s).

- **Authentication**: None
- **Resend Cooldown**: 60 seconds per email and purpose (`register` or `reset`).
- **Email Rate Limit**: Configured by `EMAIL_RATE_LIMIT_REQUESTS` and `EMAIL_RATE_LIMIT_WINDOW_SECONDS`; defaults to 5 eligible requests per email per 3600 seconds. This counter is shared across source IPs and code purposes.
- **Global IP Rate Limit**: The endpoint is also covered by the application-wide IP limit.

#### Request Body

```typescript
{
  email: string;
  purpose?: "register" | "reset"; // Default: "register"
}
```

#### Responses

- **`200 OK`**: Verification code was created and queued for delivery via email.
  ```typescript
  {
    sent: true,
    purpose: "register", // or "reset"
    expires_in: 300,
    cooldown: 60
  }
  ```

- **`400 Bad Request`**: Unknown verification purpose.
  ```typescript
  {
    sent: false,
    field: "purpose",
    message: "Unknown code purpose"
  }
  ```

- **`409 Conflict`**: Email already registered (when `purpose` is `"register"`).
  ```typescript
  {
    sent: false,
    field: "email",
    message: "Email is already registered"
  }
  ```

- **`429 Too Many Requests`**: The 60-second cooldown is active or the longer email request limit has been exhausted. Both cases use the same response schema.
  ```typescript
  {
    sent: false,
    retry_after: 45, // Seconds remaining in the applicable limit window
    message: "Please wait 45s before requesting another code"
  }
  ```

---

### `POST /verify-code`

Verifies that a code is valid for the given email and purpose without consuming it. Used for preliminary client-side step verification.

- **Authentication**: None

#### Request Body

```typescript
{
  email: string;
  code: string;
  purpose?: "register" | "reset"; // Default: "register"
}
```

#### Responses

- **`200 OK`**: Code is valid.
  ```typescript
  {
    valid: true,
    purpose: "register" // or "reset"
  }
  ```

- **`400 Bad Request`**: Invalid / expired verification code or unknown purpose.
  ```typescript
  {
    valid: false,
    field: "code" | "purpose",
    message: "Invalid or expired verification code"
  }
  ```

---

### `POST /register`

Registers a new user account. Validates and consumes the registration verification code, checks for email and username uniqueness, hashes the password with SHA-256, and creates the account.

- **Authentication**: None
- **Password Policy**:
  - Minimum 8 characters
  - At least 1 uppercase letter (`A-Z`)
  - At least 1 lowercase letter (`a-z`)
  - At least 1 numeric digit (`0-9`)

#### Request Body

```typescript
{
  email: string;
  password: string;
  code: string;               // 6-digit OTP code
  username?: string;          // Defaults to email if omitted
  phone?: string | null;
  first_name?: string | null;
  last_name?: string | null;
}
```

#### Responses

- **`200 OK`**: Account successfully created.
  ```typescript
  {
    registered: true,
    user: {
      user_id: 1,
      username: "john_doe",
      email: "john@example.com"
    }
  }
  ```

- **`400 Bad Request`**: Password failed validation policy or OTP is invalid.
  ```typescript
  {
    registered: false,
    field: "password" | "code",
    message: "Password must be at least 8 characters" // or specific policy violation
  }
  ```

- **`409 Conflict`**: Email or username is already taken.
  ```typescript
  {
    registered: false,
    field: "email" | "username",
    message: "Email is already registered" // or "Username is taken"
  }
  ```

---

### `POST /login`

Authenticates existing user credentials. On success, updates `last_login_at`, creates a session in Redis, and sets the `access_token` HTTP-only session cookie.

- **Authentication**: None

#### Request Body

```typescript
{
  email: string;
  password: string;
}
```

#### Responses

- **`200 OK`**: Login successful. `Set-Cookie` header is returned with the session token.
  ```typescript
  {
    authenticated: true,
    user: {
      user_id: 1,
      username: "john_doe",
      email: "john@example.com"
    }
  }
  ```
  *Cookie Header*: `Set-Cookie: access_token=<uuid>; Path=/; HttpOnly; SameSite=Lax`

- **`401 Unauthorized`**: Invalid email or password.
  ```typescript
  {
    authenticated: false,
    message: "Invalid email or password"
  }
  ```

---

### `GET /logout`

Invalidates the active session in Redis and clears the client's `access_token` session cookie.

- **Authentication**: Session Cookie (`access_token`)

#### Responses

- **`200 OK`**: Logout successful and cookie cleared (`Max-Age=0`).
  ```typescript
  {
    success: true
  }
  ```

- **`401 Unauthorized`**: No active session found.
  ```typescript
  {
    message: "Not logged in"
  }
  ```

---

### `POST /reset-password`

Resets the password for an active account using a valid password-reset OTP. Consumes the verification code and sends a security notification email.

- **Authentication**: None
- **Password Policy**: Same requirements as registration (8+ chars, uppercase, lowercase, digit).

#### Request Body

```typescript
{
  email: string;
  code: string;
  password: string;
}
```

#### Responses

- **`200 OK`**: Password successfully reset.
  ```typescript
  {
    reset: true,
    message: "Your password has been reset. You can sign in now."
  }
  ```

- **`400 Bad Request`**: Verification code is invalid/expired or password violates policy.
  ```typescript
  {
    reset: false,
    field: "code" | "password",
    message: "Invalid or expired verification code"
  }
  ```

---

## Users

### `GET /users/me`

Retrieves the full profile metadata of the currently authenticated user.

- **Authentication**: **Required** (`@require_session`)
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`

#### Responses

- **`200 OK`**: User profile retrieved successfully.
  ```typescript
  {
    user: {
      user_id: 1,
      username: "john_doe",
      email: "john@example.com",
      phone: "+61400000000",
      dob: "1999-05-04",
      first_name: "John",
      last_name: "Doe",
      is_active: true,
      last_login_at: "2026-08-21T01:00:00.000000Z",
      created_at: "2026-08-01T12:00:00.000000Z",
      updated_at: "2026-08-21T01:00:00.000000Z"
    }
  }
  ```

- **`401 Unauthorized`**: Missing session cookie, expired session, or user does not exist.
  ```typescript
  {
    error: "Missing Access Token" // or "Invalid Access Token" or "Invalid session user"
  }
  ```

---

### `PATCH /users/me`

Updates the editable fields on the authenticated user's own profile.

- **Authentication**: **Required** (`@require_session`)
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`

#### Request Body

Every field is optional; only the keys present in the body are written. Passing
`null` or a blank string on an optional field clears the column.

| Field | Type | Notes |
| :--- | :--- | :--- |
| `username` | `string` | Letters, numbers, `-` and `_` only; 1-32 characters; must be unique |
| `phone` | `string \| null` | Up to 20 characters; must be unique |
| `dob` | `string \| null` | `YYYY-MM-DD`; cannot be in the future or before 1900 |
| `first_name` | `string \| null` | Up to 64 characters |
| `last_name` | `string \| null` | Up to 64 characters |

`email` is **not** editable: it identifies the account and receives every
verification code. Sending it is rejected rather than silently ignored.

```typescript
{
  username: "john_doe",
  phone: "+61400000000",
  dob: "1999-05-04",
  first_name: "John",
  last_name: "Doe"
}
```

#### Responses

- **`200 OK`**: Profile updated. Returns the full refreshed user object.
  ```typescript
  {
    updated: true,
    user: { /* same shape as GET /users/me */ }
  }
  ```

- **`400 Bad Request`**: Validation failure, an attempt to change `email`, or no editable field supplied.
  ```typescript
  {
    updated: false,
    field: "username" | "phone" | "dob" | "first_name" | "last_name" | "email",
    message: "Username cannot be empty"
  }
  ```

- **`401 Unauthorized`**: Missing/expired session, or the session user no longer exists.

- **`403 Forbidden`**: Guest sessions have no profile to edit.
  ```typescript
  {
    updated: false,
    message: "Guests have no profile to edit"
  }
  ```

- **`409 Conflict`**: The username or phone number already belongs to another account.
  ```typescript
  {
    updated: false,
    field: "username" | "phone",
    message: "Username is taken"
  }
  ```

---

### `GET /users/{user_id}`

Retrieves the public profile of any creator, together with the totals and cover
image that the creator profile page renders in its header.

Every aggregate counts **only the worlds the requesting viewer is allowed to
see** (`can_view_world`), so a creator's private realms can never be inferred
from their totals. Use [`GET /worlds`](#get-worlds) with `creator_id` to list
those same worlds.

- **Authentication**: **Required** (`@require_session`) — guest sessions are accepted.
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`

#### Path Parameters

| Parameter | Type | Notes |
| :--- | :--- | :--- |
| `user_id` | `number` | The creator's user ID. Must parse as an integer. |

> **Route order**: this pattern is registered *after* `/users/me`, so the literal
> path keeps winning the match and `me` is never read as a user ID.

#### Responses

- **`200 OK`**: Creator profile retrieved successfully.
  ```typescript
  {
    user: {
      user_id: 1,
      username: "john_doe",
      email: "john@example.com",
      dob: "1999-05-04",              // null when the creator has not set one
      created_at: "2026-08-01T12:00:00.000000Z",
      is_self: false,                 // true when the viewer is this creator
      world_count: 6,                 // worlds visible to this viewer
      total_views: 380,               // summed across those worlds
      total_likes: 4,                 // summed across those worlds
      last_active_at: "2026-08-29T06:03:19.451380Z",  // newest world update, null if none
      cover_world_id: 21,             // world the header image came from, null if none
      cover_image_url: "https://..."  // resolved S3/data URL, null if none
    }
  }
  ```

  | Field | Notes |
  | :--- | :--- |
  | `is_self` | `true` only when the session user is this creator. Drives the owner-only controls (edit link, visibility filter). |
  | `world_count` / `total_views` / `total_likes` | Aggregated over viewer-visible worlds only. A guest and the owner will see different numbers for a creator with private realms. |
  | `last_active_at` | The most recent `updated_at` among those worlds; `null` when the creator has none. |
  | `cover_world_id` / `cover_image_url` | Taken from the creator's most-liked visible world that has an image, breaking ties by views then recency. Both `null` when no such world exists. |

- **`400 Bad Request`**: `user_id` is missing or is not an integer.
  ```typescript
  {
    error: "Missing/invalid user ID"
  }
  ```

- **`401 Unauthorized`**: Missing or expired session cookie.
  ```typescript
  {
    error: "Missing Access Token" // or "Invalid Access Token"
  }
  ```

- **`404 Not Found`**: No such user, or the account is inactive or soft-deleted.
  ```typescript
  {
    error: "Unable to find the creator"
  }
  ```

---

## Worlds

### `POST /worlds/new`

Creates a new world entity. Automatically records world metadata in `worlds`, generates an initial `v1.0` entry in `versions`, registers any cover image in `images` (by SHA-256 hash), and saves the initial body into `worlds_blobs`.

- **Authentication**: **Required** (`@require_session`)
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`

#### Request Body

```typescript
{
  name: string;
  description: string;       // Markdown formatted text
  genre: string;
  tags: string[];            // List of tag strings, e.g. ["Fantasy", "Magic"]
  image_url?: string | null; // S3 key (e.g. "images/<hash>.webp"), Base64 WebP Data URL, or external link
  image_hash?: string | null;// Pre-existing image hash
  is_private: boolean;
  version_name?: string;     // Defaults to "v1.0"
  notes?: string;            // Defaults to "Initial version"
}
```

#### Responses

- **`200 OK`**: World created successfully.
  ```typescript
  {
    world: {
      world_id: 42,
      creator_id: 1,
      views: 0,
      version: 1,
      version_name: "v1.0",
      name: "Aethelgard",
      description: "# Lore\nWelcome to the realm...",
      genre: "Fantasy",
      tags: ["Fantasy", "Magic"],
      image_hash: "3a7b9c...",
      image_url: "data:image/webp;base64,...",
      is_private: false,
      created_at: "2026-08-21T01:05:00.000000Z",
      updated_at: "2026-08-21T01:05:00.000000Z"
    }
  }
  ```

- **`400 Bad Request`**: Missing required field in JSON payload.
  ```typescript
  {
    error: "Missing required field"
  }
  ```

- **`401 Unauthorized`**: Authentication missing or session expired.
  ```typescript
  {
    error: "Missing Access Token"
  }
  ```

- **`500 Internal Server Error`**: Database failed to persist record.
  ```typescript
  {
    error: "Unable to create the world"
  }
  ```

---

### `GET /worlds`

Searches, filters, sorts, and paginates worlds using the latest version snapshot. Automatically enforces privacy visibility rules (public worlds, or private worlds where the requester is the creator or a collaborator). Calculates trigram keyword relevance across world names and tags, aggregates like counts, checks if the requesting user has liked each world (`is_liked`), and retrieves the latest version label.

- **Authentication**: **Required** (`@require_session`)
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`

#### Query Parameters

| Parameter | Type | Required | Default | Description |
| :--- | :--- | :---: | :--- | :--- |
| `creator_id` | `number` | No | `-1` | Filter worlds by creator user ID (`-1` matches all creators). |
| `editable` | `boolean` | No | `false` | Filter worlds where the requesting user has edit permission (`can_edit_world`), returning worlds owned by the user and worlds where the user is an active collaborator. |
| `name` | `string` | No | `""` | Case-insensitive keyword search matching world name or tags. |
| `genre` | `string` | No | `""` | Filter by exact genre name. |
| `tags` | `string` (JSON array) | No | `"[]"` | JSON array of tags (e.g. `["Fantasy", "Sci-Fi"]`). Matches worlds containing any of the specified tags. |
| `order_by` | `string` (JSON array) | No | `["relevance", "likes"]` | JSON array of field names to sort by. Allowed values: `"relevance"`, `"likes"`, `"views"`, `"created_at"`, `"updated_at"`, `"name"`. |
| `order` | `"asc" \| "desc"` | No | `"desc"` | Sort direction. |
| `offset` | `number` | No | `0` | Number of initial results to skip for pagination. |
| `max_results` | `number` | No | `10` | Maximum number of results to return. |

#### Example Requests

- **Search by keyword & sort by relevance**:
  `GET /worlds?name=mystic&order_by=["relevance"]&order=desc`
- **Search by keyword & genre**:
  `GET /worlds?name=mystic&genre=Fantasy`
- **Filter by tags & sort by most liked**:
  `GET /worlds?tags=["Magic","Adventure"]&order_by=["likes"]&order=desc`
- **Fetch creator's own worlds with pagination**:
  `GET /worlds?creator_id=1&offset=0&max_results=20`

#### Responses

- **`200 OK`**: List of matching worlds.
  ```typescript
  {
    worlds: [
      {
        world_id: 42,
        creator_id: 1,
        username: "john_doe",
        name: "Aethelgard",
        description: "# Lore\nWelcome to the realm...",
        genre: "Fantasy",
        tags: ["Fantasy", "Magic"],
        image_hash: "3a7b9c...",
        image_url: "data:image/webp;base64,...",
        is_private: false,
        created_at: "2026-08-21T01:05:00.000000Z",
        updated_at: "2026-08-21T01:05:00.000000Z",
        views: 128,
        likes: 15,
        is_liked: true,
        version: 1,
        version_name: "v1.0",
        relevance: 0.85
      }
    ]
  }
  ```

- **`400 Bad Request`**: Malformed JSON in query parameters (e.g. invalid `tags` or `order_by` format) or invalid `order` value.
  ```typescript
  {
    error: "Invalid order_by field: invalid_column"
  }
  ```

- **`401 Unauthorized`**: Authentication missing or session expired.
  ```typescript
  {
    error: "Missing Access Token"
  }
  ```

---

### `GET /worlds/{world_id}`

Fetches details and lore content for a specific world. Supports retrieving historical state snapshots via the `version` query parameter.

Also returns `can_edit` so clients can offer the editing controls to collaborators rather than the creator alone, and records the visit in `worlds_view_history` — browsing history that feeds tag affinity, kept separate from `worlds_viewers`, which grants the viewer role on private worlds.

- **Authentication**: **Required** (`@require_session`)
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`
- **Path Parameters**:
  - `world_id` (`number`, required): Numeric identifier of the world.
- **Query Parameters**:
  - `version` (`number | string`, optional): Target version to inspect. Can be a numeric version ID (e.g. `?version=1` returning the state $\le 1$) or a version name (e.g. `?version=v1.0`). If omitted, returns the latest version.

#### Responses

- **`200 OK`**: World details returned.
  ```typescript
  {
    world: {
      world_id: 42,
      creator_id: 1,
      creator_username: "alice",
      views: 11,
      likes: 5,
      is_liked: true,
      can_edit: true,          // Creator or collaborator; gates editing controls
      can_delete: true,        // Owner only; gates deletion controls
      user_role: "owner",      // Current user's role on realm: "owner" | "collaborator" | "viewer" | "guest"
      created_at: "2026-08-21T01:05:00.000000Z",
      updated_at: "2026-08-21T01:05:00.000000Z",
      version: 1,
      version_name: "v1.0",
      version_notes: "Initial version",
      version_edited_at: "2026-08-21T01:05:00.000000Z",
      version_edited_by: 1,
      name: "Aethelgard",
      description: "# Lore\nWelcome to the realm...",
      genre: "Fantasy",
      tags: ["Fantasy", "Magic"],
      image_hash: "3a7b9c...",
      image_url: "data:image/webp;base64,...",
      is_private: false
    }
  }
  ```

- **`400 Bad Request`**: Invalid or missing `world_id` parameter.
  ```typescript
  {
    error: "Missing/invalid world ID"
  }
  ```

- **`401 Unauthorized`**: Missing or invalid session cookie.
  ```typescript
  {
    error: "Missing Access Token"
  }
  ```

- **`403 Forbidden`**: User is not authorized to access this world.
  ```typescript
  {
    error: "You are not authorized to access this world"
  }
  ```

- **`404 Not Found`**: World with specified ID (or target version) does not exist.
  ```typescript
  {
    error: "Unable to find the world"
  }
  ```

---

### `GET /worlds/{world_id}/versions`

Fetches the complete chronological history of all versions and changelogs for a given world, ordered newest to oldest.

- **Authentication**: **Required** (`@require_session`)
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`
- **Path Parameters**:
  - `world_id` (`number`, required): Numeric identifier of the world.
- **Request Body**: None

#### Responses

- **`200 OK`**: Version history retrieved successfully.
  ```typescript
  {
    versions: [
      {
        version: number;                  // Internal incremental version ID (e.g. 2)
        version_number: number;           // Sequential world checkpoint number (#1, #2, ... #N)
        version_name: string;             // User-facing version label (e.g. "v2.0")
        notes: string;                    // Markdown changelog / release notes
        edited_at: string;                // ISO 8601 timestamp
        edited_by: number | null;         // User ID of editor
        edited_by_username: string | null;// Username of editor
        snapshot_name: string | null;     // Effective world name at this version
        snapshot_description: string | null; // Effective description at this version
        snapshot_genre: string | null;    // Effective genre at this version
        snapshot_tags: string[] | null;   // Effective tags at this version
        image_hash: string | null;        // Effective cover image hash
        image_url: string | null;         // Effective cover image URL
      }
    ]
  }
  ```

- **`400 Bad Request`**: Missing or invalid `world_id` parameter.
  ```typescript
  {
    error: "Missing/invalid world ID"
  }
  ```

- **`401 Unauthorized`**: Authentication missing or session expired / guest user.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

- **`403 Forbidden`**: Authenticated user is not authorized to access this private world.
  ```typescript
  {
    error: "You are not authorized to access this world"
  }
  ```

- **`404 Not Found`**: World with specified ID does not exist.
  ```typescript
  {
    error: "Unable to find the world"
  }
  ```

---

### `PATCH /worlds/{world_id}`

Partially updates an existing world entity owned by the authenticated creator.

- **New Version Checkpoint (`version_name` specified)**: Creates a new immutable entry in `versions` (e.g. `v1.5.2` or `beta-13.2.7`) with the provided changelog `notes`, and writes the new content snapshot into `worlds_blobs`.
- **In-Place Version Update (`version_name` omitted or empty)**: Assumes changes belong to the current active version. Updates the existing content blob in `worlds_blobs` directly, and updates the active version's `notes` in `versions` if `notes` is supplied.
- **Timestamp**: Automatically updates `worlds.updated_at` to `CURRENT_TIMESTAMP`.

- **Authentication**: **Required** (`@require_session`)
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`
- **Path Parameters**:
  - `world_id` (`number`, required): Numeric identifier of the world to update.

#### Request Body

All fields are optional. Only include fields that should be modified:

```typescript
{
  name?: string;             // Updated title (non-empty, 3-80 chars)
  description?: string;      // Updated lore / markdown text (min 10 chars)
  genre?: string;            // Updated primary genre
  tags?: string[];           // Updated list of tag strings, e.g. ["Fantasy", "High Magic"]
  image_url?: string | null; // Updated cover S3 key, external URL, or Base64 WebP Data URL (null to clear)
  is_private?: boolean;      // Updated privacy flag
  version_name?: string;     // Optional new version tag (e.g. "v1.5.2"). Omit to update active version in-place.
  notes?: string;            // Release changelog / notes (applied to new version or active version)
}
```

#### Responses

- **`200 OK`**: World updated successfully (returns the resolved version metadata and world record).
  ```typescript
  {
    world: {
      world_id: 42,
      creator_id: 1,
      views: 128,
      created_at: "2026-08-21T01:05:00.000000Z",
      updated_at: "2026-08-24T02:20:00.000000Z",
      version: 2,
      version_name: "v2.0",
      notes: "Updated world lore and genre",
      name: "Aethelgard: Revised Edition",
      description: "# Lore\nUpdated chronicles of the shattered realm...",
      genre: "High Magic",
      tags: ["Fantasy", "High Magic", "Lore"],
      image_hash: "3a7b9c...",
      image_url: "data:image/webp;base64,...",
      is_private: false
    }
  }
  ```

- **`400 Bad Request`**: Invalid `world_id`, malformed JSON body, or invalid field types (e.g. empty `name`, `tags` not a list, `is_private` not a boolean).
  ```typescript
  {
    error: "name cannot be empty" // or "Tags must be a list", "is_private must be a boolean", "Missing/invalid world ID"
  }
  ```

- **`401 Unauthorized`**: Authentication missing or session expired / guest user.
  ```typescript
  {
    error: "You are not logged in" // or "Missing Access Token"
  }
  ```

- **`403 Forbidden`**: Authenticated user is not the creator of this world.
  ```typescript
  {
    error: "You are not authorized to edit this world"
  }
  ```

- **`404 Not Found`**: World with specified ID does not exist.
  ```typescript
  {
    error: "Unable to find the world"
  }
  ```

- **`409 Conflict`**: The requested `version_name` already exists as an earlier version for this world.
  ```typescript
  {
    error: "Version name 'v1.0' already exists for this world",
    field: "version_name"
  }
  ```

- **`500 Internal Server Error`**: Database update failed.
  ```typescript
  {
    error: "Unable to update the world"
  }
  ```

---

### `DELETE /worlds/{world_id}`

Permanently deletes a world entity and cascades deletion to all related versions, entities, entity relations, likes, collaborator associations, and comments. Automatically identifies images associated with this world/entities that are not referenced by any other world/entity, and deletes them from both the database and AWS S3 storage. Only the creator of the world can delete it.


- **Authentication**: **Required** (`@require_session`)
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`
- **Path Parameters**:
  - `world_id` (`number`, required): Numeric identifier of the world to delete.
- **Request Body**: None

#### Responses

- **`200 OK`**: World successfully deleted.
  ```typescript
  {
    success: true
  }
  ```

- **`400 Bad Request`**: Missing or invalid `world_id` parameter.
  ```typescript
  {
    error: "Missing/invalid world ID"
  }
  ```

- **`401 Unauthorized`**: Authentication missing or session expired / guest user.
  ```typescript
  {
    error: "You are not logged in" // or "Missing Access Token"
  }
  ```

- **`403 Forbidden`**: Authenticated user is not the creator of this world.
  ```typescript
  {
    error: "You are not authorized to delete this world"
  }
  ```

- **`404 Not Found`**: World with specified ID does not exist.
  ```typescript
  {
    error: "Unable to find the world"
  }
  ```

---

### `POST /worlds/{world_id}/like`

Toggles the like/favorite status of a world for the currently authenticated user. If the user has already liked the world, the like is removed; if not, a new like is recorded. Returns the updated `liked` boolean flag and total `likes` count.

- **Authentication**: **Required** (`@require_session`)
- **Request Headers / Cookies**: `Cookie: access_token=<session_id>`
- **Path Parameters**:
  - `world_id` (`number`, required): Numeric identifier of the world to like/unlike.
- **Request Body**: None

#### Responses

- **`200 OK`**: Like status toggled successfully.
  ```typescript
  {
    liked: boolean, // true if now liked, false if unliked
    likes: number   // updated total like count
  }
  ```

- **`400 Bad Request`**: Missing or invalid `world_id` parameter.
  ```typescript
  {
    error: "Missing/invalid world ID"
  }
  ```

- **`401 Unauthorized`**: Authentication missing, guest session, or session expired.
  ```typescript
  {
    error: "You are not logged in" // or "Missing Access Token"
  }
  ```

- **`403 Forbidden`**: Cannot like a private world belonging to another user.
  ```typescript
  {
    error: "Unauthorized"
  }
  ```

- **`404 Not Found`**: World with specified ID does not exist.
  ```typescript
  {
    error: "World not found"
  }
  ```

---

### `POST /worlds/{world_id}/revert`

Reverts a world to a historical version snapshot by creating a new version. This operation is **non-destructive**: all existing versions and intervening edits remain preserved in history.

Also accessible via alias: `POST /worlds/{world_id}/versions/revert`.

**Key Behavior:**
- **New Version**: A new version entry is created with an auto-generated version name (`Revert to <version_name>`) and changelog notes (`Reverted to historical version <version_name> (snapshot #<version_number>).`), both of which can be customized or overwritten in the request payload.
- **Conditional World Blob**: A new `worlds_blobs` record is created for the new version **only if** the historical world details (name, description, genre, tags, image, is_private) differ from the latest version.
- **Entity State Restoration**: For each entity in the world, if its state in the historical snapshot differs from the latest version (it was modified or deleted in subsequent versions), an `entities_blobs` record is created at the new version restoring its historical attributes and setting `is_active = TRUE`.
- **Newer Entity Deactivation**: Any entity created after the historical version that is currently active is deactivated (`is_active = FALSE`) at the new version, ensuring the reverted world exactly matches the historical snapshot.
- **Relation Consistency**: Relations between entities are similarly restored to their historical configurations or deactivated.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: `can_edit` — the world's creator (owner) or a current collaborator.

#### Path Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `world_id` | integer | **Yes** | Unique identifier of the world to revert. |

#### Request Body

```typescript
{
  target_version: number | string; // Required: historical version ID or version_name
  version_name?: string;           // Optional: custom name for the new version (auto-generated if omitted)
  notes?: string;                  // Optional: custom changelog notes (auto-generated if omitted)
}
```

#### Responses

- **`201 Created`**: World successfully reverted and new version created.
  ```typescript
  {
    message: "Reverted successfully",
    version: 19,
    version_name: "Revert to v1.0",
    notes: "Reverted to historical version v1.0 (snapshot #1).",
    reverted_to: {
      version: 1,
      version_name: "v1.0",
      version_number: 1
    },
    world_blob_created: false,
    created_entities_count: 2,
    deactivated_entities_count: 1
  }
  ```

- **`400 Bad Request`**: Missing `target_version`, or cannot revert to the current latest version.
  ```typescript
  { error: "Cannot revert to the current latest version" }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  { error: "You are not logged in" }
  ```

- **`403 Forbidden`**: User is not the creator or a collaborator of this world.
  ```typescript
  { error: "You are not authorized to edit this world" }
  ```

- **`404 Not Found`**: World not found or target historical version not found.
  ```typescript
  { error: "Historical version '999' not found" }
  ```

- **`409 Conflict`**: Specified `version_name` already exists for this world, or world has no versions.
  ```typescript
  { error: "Version name 'v1.0' already exists for this world", field: "version_name" }
  ```

---

### `GET /worlds/{world_id}/access`

Lists the current collaborators, viewers, and pending invitations for a world. Only the world's owner (creator) may access this endpoint.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: Owner only (`creator_id == user_id`)

#### Path Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `world_id` | integer | **Yes** | Unique identifier of the world. |

#### Responses

- **`200 OK`**: Member and pending list retrieved successfully.
  ```typescript
  {
    members: Array<{
      user_id: number;
      username: string;
      role: "collaborator" | "viewer";
    }>;
    pending: Array<{
      notification_id: number;
      role: "collaborator" | "viewer";
      user_id: number;
      username: string;
      created_at: string;
    }>;
  }
  ```

- **`400 Bad Request`**: Missing or invalid `world_id`.
  ```typescript
  {
    error: "Missing/invalid world ID"
  }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

- **`403 Forbidden`**: Caller is not the owner of the world.
  ```typescript
  {
    error: "Only the owner can manage access"
  }
  ```

- **`404 Not Found`**: World does not exist.
  ```typescript
  {
    error: "World not found"
  }
  ```

---

### `POST /worlds/{world_id}/access`

Shares access to a world with another user by username, inviting them to become either a `collaborator` or a `viewer`. Creates a pending invitation notification for the target user (or updates their existing pending invitation if they already have one pending for this world). Only the world owner may share access.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: Owner only (`creator_id == user_id`)

#### Path Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `world_id` | integer | **Yes** | Unique identifier of the world. |

#### Request Body

```typescript
{
  username: string;              // Target user's exact username
  role: "collaborator" | "viewer"; // Desired access role
}
```

#### Responses

- **`200 OK`**: Invitation created or updated successfully.
  ```typescript
  {
    shared: true,
    username: string,
    role: "collaborator" | "viewer"
  }
  ```

- **`400 Bad Request`**: Missing or invalid `world_id`, missing `username`, invalid `role`, or attempted to share with oneself.
  ```typescript
  {
    error: "Username is required"
  }
  // or { "error": "Role must be 'collaborator' or 'viewer'" }
  // or { "error": "You cannot share access with yourself" }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

- **`403 Forbidden`**: Caller is not the world's owner.
  ```typescript
  {
    error: "Only the owner can share access"
  }
  ```

- **`404 Not Found`**: World not found, or target user not found / inactive / deleted.
  ```typescript
  {
    error: "World not found"
  }
  // or { "error": "User 'alice' not found" }
  ```

- **`409 Conflict`**: Target user already has the requested role on this world.
  ```typescript
  {
    error: "User 'alice' already has collaborator access"
  }
  ```

---

### `DELETE /worlds/{world_id}/access/{target_user_id}`

Revokes a collaborator or viewer's access to a world. Also cancels any pending invitations for the user. Creates a `share_revoked` notification and sends an informational email to the target user notifying them of the revocation (no action required). Only the world owner may revoke access.

Alternatively, clients may send `DELETE /worlds/{world_id}/access` with a JSON body `{ "user_id": target_user_id }` or query parameter `?user_id=target_user_id`.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: Owner only (`creator_id == user_id`)

#### Path Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `world_id` | integer | **Yes** | Unique identifier of the world. |
| `target_user_id` | integer | **Yes** | User ID whose access is being revoked. |

#### Responses

- **`200 OK`**: Access revoked successfully.
  ```typescript
  {
    revoked: true,
    user_id: number,
    username: string
  }
  ```

- **`400 Bad Request`**: Missing or invalid `world_id` or `target_user_id`, or attempting to revoke access from oneself (the owner).
  ```typescript
  {
    error: "Cannot revoke access from the owner"
  }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

- **`403 Forbidden`**: Caller is not the world's owner.
  ```typescript
  {
    error: "Only the owner can revoke access"
  }
  ```

- **`404 Not Found`**: World not found, user not found, or user does not currently hold access or pending invite.
  ```typescript
  {
    error: "User 'alice' does not have access to this world"
  }
  ```

---

## Entities

Entities are the codex entries inside a world: characters, locations, factions and anything else a world needs. Their content is versioned the same way world metadata is — the row lives in `entities`, and each version's text lives in `entities_blobs`, so past versions keep the entries they had.

**Permission model.** Reading follows `can_view`; creating and editing follow `can_edit`. These permissions are evaluated against the world's *current* creator and collaborator list. Deletion follows `can_delete`: the world creator may delete any entry, while the entry's original creator may delete it only while they remain a current world collaborator. A contributor removed from the world cannot edit or delete entries they previously wrote.

**Entity types.** Six are offered as presets — `character`, `location`, `faction`, `item`, `event`, `concept` — but a world may define its own. Any value is accepted, folded to lowercase with runs of whitespace collapsed (`"  Star   Ship "` is stored as `star ship`) so one type cannot split into several that filters treat as unrelated. Maximum 40 characters.

### `POST /worlds/{world_id}/entities`

Creates an entry in the world's current version.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: `can_edit`

#### Request Body

```typescript
{
  name: string;          // Required, non-blank
  entity_type: string;   // Required; preset or custom, max 40 chars
  description?: string;  // Markdown, defaults to ""
  tags?: string[];       // Defaults to []
  images?: string[];     // Array of S3 keys (e.g. "images/<hash>.webp") or external image URLs, max 10
  glyph_shape?: string | null;  // Knowledge graph node shape; null follows the entity type
  glyph_color?: number | null;  // RGB 0-16777215; null follows the entity type
  relations?: EntityRelationDraft[]; // Optional relations to existing active entities
}

`glyph_shape` is one of `circle`, `square`, `diamond`, `triangle`,
`triangle-down`, `pentagon`, `hexagon`, `star`, `cross`. Both glyph fields are
versioned with the rest of the entry, and leaving either `null` means the entry
keeps following its entity type's default rather than being pinned to whatever
that default was on the day it was written.
```

`relations` is saved in the same transaction as the new entity. A new relation
draft uses this shape:

```typescript
{
  other_entity_id: number;
  relation_type: string;
  directed?: boolean;
  direction?: "outgoing" | "incoming"; // Defaults to outgoing
  color?: number;                       // Defaults to 0x8D74FF
}
```

#### Responses

- **`200 OK`**: Entry created.
  ```typescript
  {
    entity: {
      entity_id: 42,
      world_id: 1,
      version: 17,
      name: "The Obsidian Citadel",
      description: "An ancient floating fortress...",
      tags: ["Capital", "Fortress"],
      entity_type: "location",
      glyph_shape: "hexagon",
      glyph_color: 1152385,
      is_active: true,
      images: [{ image_hash: "3a7b9c...", image_url: "https://...", s3_key: "images/3a7b9c....webp", caption: null, alt: null }],
      creator_id: 7,
      creator_username: "archivist",
      created_at: "2026-08-25T02:53:05.223186Z",
      updated_at: "2026-08-25T02:53:05.223186Z"
    }
  }
  ```

- **`400 Bad Request`**: Blank name, unusable `entity_type`, non-list `tags`/`images`, more than 10 images, an unknown `glyph_shape`, or a `glyph_color` outside 0-16777215.
- **`403 Forbidden`**: Not the creator or a collaborator.
- **`409 Conflict`**: The world has no version to attach the entry to.

---

### `GET /worlds/{world_id}/entities`

Lists a world's entries as they stand at a version. Soft-deleted entries (`is_active = false`) are omitted.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: `can_view`

#### Query Parameters

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `entity_type` | string | — | Filter by type; normalised the same way as on write |
| `version` | integer | latest | Read the world as of this version |
| `limit` | integer | `50` | Capped at 200 |
| `offset` | integer | `0` | Pagination offset |

Filtering happens in SQL rather than after `LIMIT`, so a filtered page is not silently short.

#### Responses

- **`200 OK`**
  ```typescript
  {
    entities: [
      {
        entity_id: 42,
        name: "The Obsidian Citadel",
        description: "...",
        tags: ["Capital"],
        entity_type: "location",
        blob_version: 17,
        creator_id: 7,
        creator_username: "archivist",
        images: [
          {
            image_hash: "3a7b9c...",
            image_url: "https://...",
            caption: null,
            alt: null
          }
        ],
        created_at: "2026-08-25T02:53:05.223186Z",
        updated_at: "2026-08-25T02:53:05.223186Z"
      }
    ],
    version: 17   // null when the world has no versions yet
  }
  ```

- **`400 Bad Request`**: Invalid `entity_type`, `limit`, `offset`, or `version`.
- **`403 Forbidden`**: The world is private and not shared with you.

---

### `GET /worlds/{world_id}/entities/{entity_id}`

Fetches a single entry, optionally as it stood at an earlier version.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: `can_view`

#### Query Parameters

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `version` | integer | latest | Read the entry as of this version |

#### Responses

- **`200 OK`**
  ```typescript
  {
    entity: {
      entity_id: 42,
      world_id: 1,
      name: "The Obsidian Citadel",
      description: "An ancient floating fortress...",
      tags: ["Capital", "Fortress"],
      entity_type: "location",
      is_active: true,
      blob_version: 17,
      creator_id: 7,
      creator_username: "archivist",
      images: [
        {
          image_hash: "3a7b9c...",
          image_url: "https://...",
          caption: null,
          alt: null
        }
      ],
      created_at: "2026-08-25T02:53:05.223186Z",
      updated_at: "2026-08-25T02:53:05.223186Z"
    },
    version: 17,
    can_delete: true // False for historical versions or users without delete permission
  }
  ```

`can_delete` is only true when the latest version is requested and the current user satisfies the deletion rules. Clients should use it to decide whether to display destructive controls.

- **`400 Bad Request`**: Invalid world or entity ID.
- **`403 Forbidden`**: The world is private and not shared with you.
- **`404 Not Found`**: No such entry in this world, or it has been removed.

---

### `GET /worlds/{world_id}/entities/{entity_id}/versions`

Fetches the chronological version history of all world checkpoints where modifications were made to a specific entity.

Each version entry includes the snapshot of the entity at that checkpoint and its ordinal `version_number` (counting across all world checkpoints in that realm, e.g. #4 and #7 out of 10 total world versions).

- **Authentication**: **Required** (`@require_session`)
- **Permission**: `can_view` — evaluated against the world.
- **Path Parameters**:
  - `world_id` (`number`, required): Numeric identifier of the host world.
  - `entity_id` (`number`, required): Numeric identifier of the entity.

#### Responses

- **`200 OK`**: Entity version history retrieved successfully.
  ```typescript
  {
    total_world_versions: number; // Total number of versions in the host world
    versions: [
      {
        version: number;                  // Internal incremental version ID
        version_number: number;           // Ordinal world checkpoint number (#1..#N across realm)
        version_name: string;             // User-facing version label (e.g. "v1.2")
        notes: string | null;             // Changelog notes associated with this version
        edited_at: string;                // ISO 8601 timestamp
        edited_by: number | null;         // User ID of editor
        edited_by_username: string | null;// Username of editor
        snapshot_name: string | null;     // Entity name at this version
        snapshot_description: string | null; // Entity markdown description at this version
        snapshot_tags: string[] | null;   // Entity tags at this version
        snapshot_entity_type: string | null; // Entity classification type at this version
        image_hash: string | null;        // Entity primary image hash at this version
        image_url: string | null;         // Resolved primary image URL
      }
    ]
  }
  ```

- **`400 Bad Request`**: Missing or invalid `world_id` or `entity_id`.
  ```typescript
  {
    error: "Missing/invalid world or entity ID"
  }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

- **`403 Forbidden`**: The world is private and not shared with you.
  ```typescript
  {
    error: "You are not authorized to view this world"
  }
  ```

- **`404 Not Found`**: World or entity does not exist.
  ```typescript
  {
    error: "Unable to find entity or world"
  }
  ```

---

### `PATCH /worlds/{world_id}/entities/{entity_id}`

Edits an entry in the world's current version. Fields left out of the body keep their existing values.

If the current version already holds a blob for this entry it is updated in place; if the entry was last written in an earlier version, a new blob is inserted at the current one and the earlier version keeps what it had.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: `can_edit` — evaluated against the world, not the entry's author.

#### Request Body

```typescript
{
  name?: string;
  entity_type?: string;
  description?: string;
  tags?: string[];
  images?: string[];   // Omitted leaves images untouched; [] clears them
  glyph_shape?: string | null;  // Omitted keeps the current shape; null clears the override
  glyph_color?: number | null;  // Omitted keeps the current colour; null clears the override
  relations?: EntityRelationDraft[]; // Omitted leaves relations untouched
}
```

The distinction on `images` matters: without it, any partial edit would drop an entry's pictures.

The same omission rule applies to `relations`. When supplied, the list is the
desired complete active relation set for that entity:

- an existing row includes `relation_id` and may update type, direction flag, or color;
- a new row includes `other_entity_id` and `direction`;
- an existing relation omitted from the list is soft-deleted in the current version;
- changing an existing relation's endpoint requires removing it and adding a new row,
  because endpoints are permanent relation identity rather than versioned content.

#### Responses

- **`200 OK`**: Returns the entry as it now stands, in the same shape as `GET`.
- **`400 Bad Request`**: The merged entry fails validation (blank name, unusable type, and so on). Nothing is written.
- **`403 Forbidden`**: Not the creator or a current collaborator.
- **`404 Not Found`**: No such entry in this world, or it has been removed.
- **`409 Conflict`**: The world has no version to edit.

---

### `DELETE /worlds/{world_id}/entities/{entity_id}`

Soft-deletes an entry from the world's current version. The base `entities` row is retained, and the current version's `entities_blobs.is_active` value is set to `false`. Earlier versions remain unchanged and can still be viewed through version history.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: `can_delete` — granted to either:
  - the world creator; or
  - the entry's original creator, provided they are still a current collaborator on the world.

This endpoint does not create a new world version. It records the deletion in the current working version.

#### Responses

- **`200 OK`**: Entry removed from the current version.
  ```typescript
  { success: true }
  ```
- **`400 Bad Request`**: Missing or invalid world or entity ID.
- **`401 Unauthorized`**: User is not logged in.
- **`403 Forbidden`**: User does not have permission to delete the entry.
- **`404 Not Found`**: No such active entry exists in this world at the current version.
- **`409 Conflict`**: The world has no current version to delete the entry from.

---

## Entity Relations

### `GET /worlds/{world_id}/entities/{entity_id}/relations`

Lists all active relations touching an entity at the selected version. It is
used by the Entity edit form to reconstruct its optional Relation section.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: `can_view_entity`
- **Query parameter**: `version` (integer, defaults to the world's latest version)

#### Responses

- **`200 OK`**: `{ relations: EntityRelation[], version: number | null }`
- **`400 Bad Request`**: Invalid world, entity, or version.
- **`403 Forbidden`**: The user cannot view the entity's world.

---

### `GET /worlds/{world_id}/relations`

Lists all active relations in a world as they stand at a version.

- **Authentication**: **Required**
- **Permission**: `can_view_world`
- **Query parameters**:
  - `version`: optional version ID; defaults to latest.
  - `entity_id`: optional endpoint filter.

Returns `{ relations: EntityRelation[], version: number | null }`.

---

### `GET /worlds/{world_id}/relations/{relation_id}`

Returns one active relation, optionally at `?version=<id>`.

- **Authentication**: **Required**
- **Permission**: `can_view_world`
- **`404 Not Found`**: The relation does not belong to this world, did not exist
  at the requested version, or was inactive at that version.

---

### `PATCH /worlds/{world_id}/relations/{relation_id}`

Partially updates a relation's versioned content in the current working version.
Omitted fields keep their current values. Relation endpoints cannot be changed.

```typescript
{
  relation_type?: string;
  directed?: boolean;
  color?: number;
}
```

- **Authentication**: **Required**
- **Permission**: `can_edit_world`
- Uses an upsert, so repeated edits without a new World version overwrite the
  current blob; editing after a new version creates a new snapshot.

---

### `DELETE /worlds/{world_id}/relations/{relation_id}`

Soft-deletes a relation by writing `is_active = false` in the current working
version. Older versions retain the active relation.

- **Authentication**: **Required**
- **Permission**: `can_edit_world`
- **`200 OK`**: `{ success: true }`
- **`404 Not Found`**: Missing or already inactive relation.
- **`409 Conflict`**: The world has no version to record the deletion in.

---

### `POST /worlds/{world_id}/relations`

Creates a relation between two active entities in the world's current version.
Creating a relation does not create a new world version. When the user creates a
new checkpoint first, the relation is attached to that new active version.

For a directed relation, `entity_1` is the source and `entity_2` is the target.
An undirected relation treats the two endpoints as peers.

- **Authentication**: **Required** (`@require_session`)
- **Permission**: `can_edit_world`

#### Request Body

```typescript
{
  entity_1: number;       // Required positive entity ID
  entity_2: number;       // Required positive entity ID, different from entity_1
  relation_type: string;  // Required, non-blank, max 80 characters
  directed?: boolean;     // Defaults to false
  color?: number;         // RGB integer 0x000000..0xFFFFFF; defaults to 0x8D74FF
}
```

Both entities must belong to the world in the URL and must be active at the
world's current version.

#### Responses

- **`200 OK`**

  ```typescript
  {
    relation: {
      relation_id: 9,
      world_id: 1,
      entity_1: 10,
      entity_2: 20,
      version: 17,
      relation_type: "member of",
      directed: true,
      color: 9270527,
      is_active: true,
      created_at: "2026-08-28T00:00:00Z",
      updated_at: "2026-08-28T00:00:00Z"
    }
  }
  ```

- **`400 Bad Request`**: Invalid IDs, self-relation, relation type, direction, or color.
- **`403 Forbidden`**: The user cannot edit this world.
- **`404 Not Found`**: Either endpoint is missing, inactive, or belongs to another world.
- **`409 Conflict`**: The world has no version to attach the relation to.

---

## Notifications

Notifications alert users to events requiring attention or action, such as invitations to view or collaborate on a world.

### `GET /notifications/unread-count`

Returns the number of unread notifications for the currently logged-in user.

- **Authentication**: **Required** (`@require_session`)

#### Responses

- **`200 OK`**: Unread count retrieved.
  ```typescript
  {
    count: number;
  }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

---

### `GET /notifications`

Retrieves a paginated list of notifications for the currently logged-in user, ordered by most recent first.

- **Authentication**: **Required** (`@require_session`)

#### Query Parameters

| Parameter | Type | Default | Description |
| :--- | :--- | :---: | :--- |
| `limit` | integer | `20` | Maximum number of notifications to return (capped at 50). |
| `offset` | integer | `0` | Number of notifications to skip for pagination. |

#### Responses

- **`200 OK`**: Notifications retrieved.
  ```typescript
  {
    notifications: Array<{
      notification_id: number;
      type: string;
      payload: Record<string, any>;
      is_read: boolean;
      is_actioned: boolean;
      created_at: string;
    }>;
  }
  ```

- **`400 Bad Request`**: Invalid pagination query parameters.
  ```typescript
  {
    error: "Invalid pagination parameters"
  }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

---

### `POST /notifications/{notification_id}/accept`

Accepts an actionable notification (e.g. `share_invite`). If accepting a world access invitation, grants the user membership in `worlds_collaborators` or `worlds_viewers` (switching roles if they previously had the other role), and marks the notification as actioned and read.

- **Authentication**: **Required** (`@require_session`)

#### Path Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `notification_id` | integer | **Yes** | Unique identifier of the notification. |

#### Responses

- **`200 OK`**: Invitation accepted and access granted.
  ```typescript
  {
    accepted: true,
    world_id: number,
    role: "collaborator" | "viewer"
  }
  ```

- **`400 Bad Request`**: Missing/invalid notification ID, notification type is not actionable (not `share_invite`), or invalid notification payload.
  ```typescript
  {
    error: "This notification cannot be accepted"
  }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

- **`404 Not Found`**: Notification does not exist for this user, or the invited world no longer exists.
  ```typescript
  {
    error: "Notification not found"
  }
  // or { "error": "The world no longer exists" }
  ```

- **`409 Conflict`**: Notification has already been actioned (accepted or declined).
  ```typescript
  {
    error: "This notification has already been actioned"
  }
  ```

---

### `POST /notifications/{notification_id}/decline`

Declines an actionable notification (e.g. `share_invite`), marking it as actioned and read without granting access.

- **Authentication**: **Required** (`@require_session`)

#### Path Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `notification_id` | integer | **Yes** | Unique identifier of the notification. |

#### Responses

- **`200 OK`**: Invitation declined.
  ```typescript
  {
    declined: true
  }
  ```

- **`400 Bad Request`**: Missing or invalid notification ID.
  ```typescript
  {
    error: "Missing/invalid notification ID"
  }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

- **`404 Not Found`**: Notification does not exist for this user.
  ```typescript
  {
    error: "Notification not found"
  }
  ```

- **`409 Conflict`**: Notification has already been actioned.
  ```typescript
  {
    error: "This notification has already been actioned"
  }
  ```

---

### `POST /notifications/{notification_id}/read`

Marks a single notification as read.

- **Authentication**: **Required** (`@require_session`)

#### Path Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `notification_id` | integer | **Yes** | Unique identifier of the notification. |

#### Responses

- **`200 OK`**: Notification marked as read.
  ```typescript
  {
    success: true
  }
  ```

- **`400 Bad Request`**: Missing or invalid notification ID.
  ```typescript
  {
    error: "Missing/invalid notification ID"
  }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

---

### `POST /notifications/read-all`

Marks all unread notifications for the logged-in user as read.

- **Authentication**: **Required** (`@require_session`)

#### Responses

- **`200 OK`**: All unread notifications marked as read.
  ```typescript
  {
    success: true
  }
  ```

- **`401 Unauthorized`**: User is not logged in.
  ```typescript
  {
    error: "You are not logged in"
  }
  ```

---

## Images & Media Storage

Image assets in OpenWorld are uploaded through the dedicated `/images/upload` endpoint and referenced by their persistent storage `s3_key`. Presigned S3 URLs are generated on read with a 1-hour expiration time and are never stored in the database.

---

### `POST /images/upload`

Uploads an image asset to S3 storage, automatically sanitizing, resizing, and compressing it to WebP format. Returns the persistent storage `s3_key`, a temporary presigned `image_url` for immediate client-side rendering/preview, and the computed SHA-256 `image_hash`.

Clients use `s3_key` when submitting entity or world creation/update requests. This prevents temporary presigned URLs from being saved in the database or breaking on cache expiration.

#### Request

- **Headers**:
  - `Cookie: access_token=<session_id>`
  - `Content-Type: multipart/form-data` OR `Content-Type: application/json`
- **Body**:
  - **Multipart**: Form field `file` containing an image binary (`image/png`, `image/jpeg`, `image/webp`, `image/gif`).
  - **JSON**:
    ```typescript
    {
      image?: string;     // Base64 Data URL or raw base64 string
      image_url?: string; // Alternative property name for base64 data
      data?: string;      // Alternative property name for base64 data
    }
    ```

#### Image Processing & Constraints

- **Maximum Raw Size**: 10 MB (`MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024`).
- **Processing**: EXIF metadata stripped, orientation auto-rotated, downscaled to a max dimension of 1600px width/height while preserving aspect ratio, and compressed to WebP (`quality=82`).
- **Storage Path**: AWS S3 / Cloudflare R2 under `images/<sha256>.webp`.
- **Database**: Upserted into `images` table:
  ```sql
  INSERT INTO images (image_hash, image_url, s3_key, uploaded_by)
  VALUES (%s, NULL, %s, %s)
  ON CONFLICT (image_hash) DO NOTHING;
  ```

#### Responses

- **`200 OK`**: Image uploaded, compressed, and registered.
  ```typescript
  {
    s3_key: string;     // e.g. "images/344556ad7e43ec8bdb8cdecb93c3f909008fefd2337bedbda0b135e8f2b299d2.webp"
    image_url: string;  // Fresh 1-hour presigned GET URL for immediate UI preview
    image_hash: string; // 64-character SHA-256 hex digest of the compressed WebP asset
  }
  ```

- **`400 Bad Request`**: No image file or data provided, or invalid/corrupted/unsupported image file.
- **`401 Unauthorized`**: Unauthenticated (missing or invalid session cookie).
- **`413 Payload Too Large`**: Image exceeds 10MB limit.
- **`500 Internal Server Error`**: S3 storage upload or database write failure.

---

### Architecture & Storage Flow

OpenWorld uses direct S3 key tracking to avoid caching expired presigned URLs and prevent redundant data uploads:

1. **Asset Upload**:
   - The client uploads image files directly to `POST /images/upload`.
   - The backend sanitizes, auto-rotates, downscales (max 1600px), converts to WebP (`quality=82`), uploads to S3 under `images/<sha256>.webp`, and records the entry in the `images` table with `s3_key = 'images/<sha256>.webp'` and `image_url = NULL`.
   - The endpoint returns `{ s3_key, image_url, image_hash }`. The frontend stores `s3_key` for submission and uses the presigned `image_url` for local preview.

2. **Payload Submission**:
   - When creating or updating worlds (`POST /worlds/new`, `PATCH /worlds/{world_id}`) or entities (`POST /worlds/{world_id}/entities`, `PATCH /worlds/{world_id}/entities/{entity_id}`), clients supply `s3_key` directly (e.g. `"images/<sha256>.webp"`), or an external HTTP(S) URL.
   - Presigned S3 URLs are NEVER sent back or parsed via regex; clients and backend track the canonical `s3_key`.
   - If a client provides an external URL (e.g. `https://example.com/art.png`), it is stored with `image_url = '<url>'` and `s3_key = NULL`.
   - If a client supplies raw base64 data directly to world/entity creation endpoints, it is processed into S3 on the fly following the same compression and storage rules.

3. **Database Constraints (`images` table)**:
   ```sql
   CREATE TABLE IF NOT EXISTS images (
       image_hash      TEXT NOT NULL PRIMARY KEY,
       image_url       TEXT,
       s3_key          TEXT,
       caption         TEXT,
       alt             TEXT,
       uploaded_by     BIGINT          REFERENCES users(user_id)       ON DELETE SET NULL,
       created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

       CONSTRAINT check_image_source CHECK ((image_url IS NULL) <> (s3_key IS NULL))
   );
   ```
   Exactly one of `image_url` or `s3_key` must be non-null:
   - For S3-managed images: `image_url = NULL`, `s3_key = 'images/<sha256>.webp'`.
   - For external images: `image_url = '<url>'`, `s3_key = NULL`.

4. **Resolution on Retrieval**:
   - World and entity retrieval endpoints return both `image_url` and `s3_key`:
     - If `s3_key` is present: `image_url` is dynamically resolved into a fresh presigned GET URL (1-hour TTL), and `s3_key` is provided so the client can reuse it in future updates without URL parsing.
     - If `image_url` is an external URL: returned as-is (`s3_key = NULL`).

5. **Cache Expiration Strategy**:
   - Redis cached responses use fixed-window TTLs without sliding expiration on cache reads (`client.expire`), guaranteeing that cached presigned URLs naturally expire and are refreshed before their S3 signature invalidates.

---


## Middleware & Decorators

### `enforce_ip_rate_limit`

FastAPI global dependency enforcing the shared per-IP request limit before endpoint logic executes.

- **Location**: `backend/utils/rate_limiter.py`
- **Registration**: Added to the application with `FastAPI(dependencies=[Depends(enforce_ip_rate_limit)])`.
- **Mechanism**:
  1. Resolves client IP address checking `CF-Connecting-IP`, `X-Real-IP`, `X-Forwarded-For` (leftmost IP), falling back to `request.client.host` (or `"unknown"` if unavailable).
  2. Hashes the address before using it in the Redis key.
  3. Atomically increments the fixed-window counter.
  4. Raises `HTTPException(429)` with retry and limit headers when the configured request count is exceeded.
- **Configuration**: `IP_RATE_LIMIT_REQUESTS` and `IP_RATE_LIMIT_WINDOW_SECONDS`.

### `consume_email_rate_limit`

Endpoint-specific helper used by `POST /send-code` to prevent repeated verification-code requests to one email address, even when requests originate from different IP addresses.

- **Location**: `backend/utils/rate_limiter.py`
- **Mechanism**:
  1. Trims and lowercases the email address, then hashes it for the Redis key.
  2. Atomically increments a fixed-window counter scoped only to that email address.
  3. Returns the limit decision, remaining request count, and retry time to `/send-code`.
- **Configuration**: `EMAIL_RATE_LIMIT_REQUESTS` and `EMAIL_RATE_LIMIT_WINDOW_SECONDS`.
- **Interaction with Cooldown**: The existing per-email-and-purpose 60-second cooldown runs first, so requests rejected by the short cooldown do not consume the longer email quota.

### `require_session`

FastAPI endpoint decorator enforcing session authentication.

- **Location**: `backend/utils/session.py`
- **Mechanism**:
  1. Inspects the incoming request cookies for `access_token`.
  2. Queries Redis for key `session:<sha256(access_token)>`.
  3. Resets session TTL to **3600 seconds** upon successful match (sliding session).
  4. Populates `request.state.user_id` and `request.state.username`.
- **Status Errors**:
  - `400 Bad Request`: Request object unavailable.
  - `401 Unauthorized`: Cookie missing or session expired/invalid.

### `log_endpoint`

FastAPI endpoint decorator providing asynchronous API auditing and logging.

- **Location**: `backend/utils/logger.py`
- **Mechanism**:
  1. Captures request path, client IP, payload, response code, and response payload.
  2. Protects sensitive parameters (`password`, `code`) by hashing values with SHA-256 before persistence.
  3. Truncates long string values (>200 chars) with SHA-256 fingerprints to prevent database bloat while maintaining auditability.
  4. Queues non-blocking insert into the PostgreSQL `api_logs` table via `BackgroundTasks`.

## Linear versioning preconditions

World PATCH, entity/relation content mutations, approval, discard, and revert
require `If-Match: <version_context.write_token>` from the loaded snapshot.
Missing tokens return `428 VERSION_REQUIRED`; stale tokens return
`409 VERSION_CHANGED`. GET `version=pending` never creates a draft. World/entity
GET `for_edit=true` selects the pending snapshot if one exists, otherwise the
current release, and requires edit permission.

Only owners can approve/discard/revert. A pending version blocks creating a
separate release or reverting (`409 PENDING_EXISTS`). Owners may amend the
current release only when no pending version exists. Approval publishes the
entire reviewed pending revision. See the
[complete contract](Collaborative_Editing_Implementation_Plan.md) for examples.
