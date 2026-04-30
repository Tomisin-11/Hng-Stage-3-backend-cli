# Insighta Labs+ — CLI

> Globally installable CLI for the Insighta Labs+ Profile Intelligence Platform

## Installation

```bash
git clone <repo>
cd insighta-cli
npm install
npm install -g .

# Verify installation
insighta --version
```

## Commands

### Authentication
```bash
insighta login          # GitHub OAuth (opens browser)
insighta logout         # Revoke session, delete ~/.insighta/credentials.json
insighta whoami         # Show current user
```

### Profiles
```bash
# List with filters
insighta profiles list
insighta profiles list --gender male
insighta profiles list --country NG
insighta profiles list --age-group adult
insighta profiles list --min-age 25 --max-age 40
insighta profiles list --sort-by age --order desc
insighta profiles list --page 2 --limit 20

# Get single profile
insighta profiles get <id>

# Natural language search
insighta profiles search "young males from Nigeria"
insighta profiles search "adult females"
insighta profiles search "people aged 25 to 35 from Germany"

# Create profile (admin only)
insighta profiles create --name "Harriet Tubman"

# Export CSV (saved to current directory)
insighta profiles export --format csv
insighta profiles export --format csv --gender male --country NG
```

## Credentials Storage

Tokens are stored at `~/.insighta/credentials.json` with `chmod 600` (owner read/write only).

```json
{
  "access_token": "eyJ...",
  "refresh_token": "eyJ...",
  "expires_at": "2024-01-01T00:03:00.000Z",
  "user": { "id": "...", "username": "...", "role": "analyst" }
}
```

## Token Handling

- Access tokens expire in **3 minutes**. The CLI auto-refreshes them 30 seconds before expiry.
- If refresh fails (refresh token also expired), the CLI clears credentials and prompts re-login.
- All API requests include `X-API-Version: 1` and `Authorization: Bearer <token>`.

## Custom Backend URL

```bash
export INSIGHTA_API=https://your-deployed-backend.com
insighta login
```

## Authentication Flow

1. `insighta login` generates a PKCE `code_verifier` + `code_challenge`
2. Sends `code_verifier` to backend → backend stores it + returns GitHub auth URL
3. CLI opens URL in browser, starts local server on `http://localhost:9876`
4. After GitHub approval, callback arrives at local server
5. Local server forwards code + state to backend
6. Backend returns `access_token` + `refresh_token` in JSON
7. CLI saves tokens to `~/.insighta/credentials.json`
8. Prints: `Logged in as @username`
