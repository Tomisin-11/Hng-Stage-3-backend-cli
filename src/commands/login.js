// src/commands/login.js
import http from 'http';
import { URL } from 'url';
import chalk from 'chalk';
import ora from 'ora';
import axios from 'axios';
import crypto from 'crypto';
import { saveCredentials, API_BASE } from '../auth/credentials.js';

const CALLBACK_PORT = 9876;

function generateVerifier() {
  return crypto.randomBytes(32).toString('hex');
}

function generateChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier)
    .digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

export async function loginCommand() {
  const spinner = ora('Initialising GitHub OAuth with PKCE...').start();

  const codeVerifier = generateVerifier();

  let authUrl;
  try {
    const initRes = await axios.get(
      `${API_BASE}/auth/github?source=cli&code_verifier=${codeVerifier}`
    );
    authUrl = initRes.data.url;
    spinner.succeed('PKCE challenge generated');
  } catch (err) {
    spinner.fail('Could not reach backend');
    console.error(chalk.red(`\n  Is the backend running at ${API_BASE}?\n  Error: ${err.message}\n`));
    process.exit(1);
  }

  // Always print the URL — user can open it manually if browser doesn't open
  console.log(chalk.cyan('\n  Open this URL in your browser to log in:\n'));
  console.log(chalk.bold.white('  ' + authUrl));
  console.log(chalk.gray('\n  Waiting for GitHub to redirect back...\n'));

  // Try to open browser (best-effort, won't crash if it fails)
  try {
    const { default: open } = await import('open');
    await open(authUrl);
  } catch {
    // Browser didn't open — user will use the printed URL manually
  }

  // Start local server to receive the OAuth callback
  const waitSpinner = ora('Waiting for authentication...').start();

  const tokenData = await new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url, `http://localhost:${CALLBACK_PORT}`);
      if (!reqUrl.pathname.startsWith('/callback')) {
        res.writeHead(404); res.end(); return;
      }

      const code = reqUrl.searchParams.get('code');
      const state = reqUrl.searchParams.get('state');
      const oauthError = reqUrl.searchParams.get('error');

      const html = (ok, msg) => `<!DOCTYPE html><html>
        <head><title>Insighta CLI</title>
        <style>body{font-family:system-ui;display:flex;align-items:center;
        justify-content:center;min-height:100vh;background:#0a0a0f;color:#e8e8f0}
        .card{background:#111118;border:1px solid #252535;border-radius:12px;
        padding:2rem;text-align:center}</style></head>
        <body><div class="card">
        <h2 style="font-size:2rem;margin-bottom:1rem">${ok ? '✅' : '❌'}</h2>
        <h2>${ok ? 'Logged in!' : 'Login failed'}</h2>
        <p>${msg}</p>
        <p style="color:#64748b;margin-top:1rem">You can close this tab and return to your terminal.</p>
        </div></body></html>`;

      if (oauthError) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(html(false, `GitHub denied: ${oauthError}`));
        server.close();
        reject(new Error(`OAuth denied: ${oauthError}`));
        return;
      }

      if (!code || !state) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        res.end(html(false, 'Missing code or state'));
        server.close();
        reject(new Error('Missing code or state'));
        return;
      }

      try {
        const callbackRes = await axios.get(
          `${API_BASE}/auth/github/callback?code=${code}&state=${state}&src=cli`
        );
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(html(true, `Welcome, @${callbackRes.data.user.username}!`));
        server.close();
        resolve(callbackRes.data);
      } catch (err) {
        const msg = err.response?.data?.message || err.message;
        res.writeHead(500, { 'Content-Type': 'text/html' });
        res.end(html(false, msg));
        server.close();
        reject(new Error(msg));
      }
    });

    server.on('error', (err) => {
      // Port 9876 already in use
      if (err.code === 'EADDRINUSE') {
        waitSpinner.fail(`Port ${CALLBACK_PORT} is already in use`);
        console.error(chalk.red(`\n  Close any other process using port ${CALLBACK_PORT} and try again.\n`));
      }
      reject(err);
    });

    server.listen(CALLBACK_PORT, '127.0.0.1', () => {
      // 10-minute timeout
      setTimeout(() => {
        server.close();
        reject(new Error('Login timed out after 10 minutes'));
      }, 10 * 60 * 1000);
    });
  });

  waitSpinner.succeed('Authentication complete!');

  saveCredentials({
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token,
    expires_at: new Date(Date.now() + tokenData.expires_in * 1000).toISOString(),
    user: tokenData.user,
  });

  console.log(chalk.green(`\n  Logged in as ${chalk.bold('@' + tokenData.user.username)}`));
  console.log(chalk.gray(`  Role: ${tokenData.user.role}`));
  console.log(chalk.gray(`  Credentials saved to ~/.insighta/credentials.json\n`));
}
