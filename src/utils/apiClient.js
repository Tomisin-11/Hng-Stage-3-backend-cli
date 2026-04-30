// src/utils/apiClient.js
//
// Axios instance for all CLI API calls.
//
// Automatically:
//   1. Attaches Authorization: Bearer <token>
//   2. Attaches X-API-Version: 1 header (required by TRD on all /api/* routes)
//   3. On 401: silently refreshes token and retries once
//   4. On failed refresh: clears credentials and shows re-login prompt

import axios from 'axios';
import { loadCredentials, saveCredentials, clearCredentials, API_BASE } from '../auth/credentials.js';
import chalk from 'chalk';

const client = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: 15000,
  headers: {
    'X-API-Version': '1',  // TRD: required on all /api/* endpoints
  },
});

// ── REQUEST INTERCEPTOR: attach Bearer token ──
client.interceptors.request.use(async (config) => {
  const creds = await loadCredentials();
  if (creds?.access_token) {
    config.headers['Authorization'] = `Bearer ${creds.access_token}`;
  }
  return config;
});

// ── RESPONSE INTERCEPTOR: retry once on 401 ──
let refreshing = false;

client.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;

    if (error.response?.status === 401 && !original._retried && !refreshing) {
      original._retried = true;
      refreshing = true;

      try {
        const creds = await loadCredentials();
        if (!creds?.refresh_token) throw new Error('no refresh token');

        const res = await axios.post(`${API_BASE}/auth/refresh`, {
          refresh_token: creds.refresh_token,
        });

        creds.access_token = res.data.access_token;
        if (res.data.refresh_token) creds.refresh_token = res.data.refresh_token;
        creds.expires_at = new Date(Date.now() + res.data.expires_in * 1000).toISOString();
        saveCredentials(creds);

        original.headers['Authorization'] = `Bearer ${res.data.access_token}`;
        refreshing = false;
        return client(original);
      } catch {
        refreshing = false;
        clearCredentials();
        console.error(chalk.red('\n⚠  Session expired. Please run: insighta login\n'));
        process.exit(1);
      }
    }

    return Promise.reject(error);
  }
);

export default client;
