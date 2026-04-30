#!/usr/bin/env node
// src/index.js
//
// Insighta Labs+ CLI
// Globally installable: npm install -g .
//
// TRD COMMANDS:
//   insighta login
//   insighta logout
//   insighta whoami
//
//   insighta profiles list [options]
//   insighta profiles get <id>
//   insighta profiles search "<query>"
//   insighta profiles create --name "<name>"
//   insighta profiles export --format csv [--gender male] [--country NG]

import { Command } from 'commander';
import chalk from 'chalk';
import { loadCredentials, clearCredentials, API_BASE } from './auth/credentials.js';
import { loginCommand } from './commands/login.js';
import {
  listProfiles, getProfile, searchProfiles,
  createProfile, exportProfiles,
} from './commands/profiles.js';
import apiClient from './utils/apiClient.js';
import axios from 'axios';

const program = new Command();

program
  .name('insighta')
  .description('Insighta Labs+ CLI — Profile Intelligence Platform')
  .version('3.0.0');

// ────────────────────────────────────────────────────────────
// AUTH COMMANDS
// ────────────────────────────────────────────────────────────

program
  .command('login')
  .description('Log in with your GitHub account')
  .action(loginCommand);

program
  .command('logout')
  .description('Log out and remove stored credentials')
  .action(async () => {
    const creds = await loadCredentials();
    if (!creds) {
      console.log(chalk.yellow('  You are not logged in.'));
      return;
    }
    try {
      await axios.post(`${API_BASE}/auth/logout`, {
        refresh_token: creds.refresh_token,
      });
    } catch { /* best-effort */ }
    clearCredentials();
    console.log(chalk.green('  Logged out successfully.\n'));
  });

program
  .command('whoami')
  .description('Show the currently authenticated user')
  .action(async () => {
    const creds = await loadCredentials();
    if (!creds) {
      console.log(chalk.yellow('  Not logged in. Run: insighta login'));
      process.exit(1);
    }
    try {
      const res = await apiClient.get('../auth/me'.replace('../', `${API_BASE}/`));
      // Use the auth endpoint directly (not under /api)
      const authRes = await axios.get(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${creds.access_token}` },
      });
      const u = authRes.data.data;
      console.log(`\n  ${chalk.bold.white(u.username)}`);
      console.log(`  Role: ${u.role === 'admin' ? chalk.red('admin') : chalk.blue('analyst')}`);
      console.log(`  Email: ${chalk.gray(u.email || 'hidden')}`);
      console.log(`  Member since: ${chalk.gray(u.created_at)}\n`);
    } catch (err) {
      const msg = err.response?.data?.message || err.message;
      console.error(chalk.red(`\n  Failed to fetch user info: ${msg}\n`));
      process.exit(1);
    }
  });

// ────────────────────────────────────────────────────────────
// PROFILES COMMAND GROUP
// ────────────────────────────────────────────────────────────

const profiles = program
  .command('profiles')
  .description('Manage profiles');

// insighta profiles list [options]
profiles
  .command('list')
  .description('List profiles with optional filters')
  .option('--gender <gender>', 'Filter by gender (male/female)')
  .option('--country <code>', 'Filter by country code (e.g. NG, US, GB)')
  .option('--age-group <group>', 'Filter by age group (adult, young-adult, middle-aged, senior)')
  .option('--min-age <n>', 'Minimum age filter')
  .option('--max-age <n>', 'Maximum age filter')
  .option('--sort-by <field>', 'Sort field: age, name, gender, country_name, created_at')
  .option('--order <dir>', 'Sort direction: asc or desc (default: desc)')
  .option('--page <n>', 'Page number (default: 1)')
  .option('--limit <n>', 'Results per page (default: 10, max: 100)')
  .action(listProfiles);

// insighta profiles get <id>
profiles
  .command('get <id>')
  .description('Get a single profile by ID')
  .action(getProfile);

// insighta profiles search "<query>"
profiles
  .command('search <query>')
  .description('Natural language profile search')
  .option('--page <n>', 'Page number')
  .option('--limit <n>', 'Results per page')
  .action(searchProfiles);

// insighta profiles create --name "<name>"
profiles
  .command('create')
  .description('Create a new profile from a name (admin only)')
  .requiredOption('--name <name>', 'Full name to look up')
  .action(createProfile);

// insighta profiles export --format csv [filters]
profiles
  .command('export')
  .description('Export profiles as CSV (saved to current directory)')
  .requiredOption('--format <format>', 'Export format: csv')
  .option('--gender <gender>', 'Filter by gender')
  .option('--country <code>', 'Filter by country code')
  .option('--age-group <group>', 'Filter by age group')
  .action(exportProfiles);

// ────────────────────────────────────────────────────────────
// UNKNOWN COMMANDS
// ────────────────────────────────────────────────────────────
program.on('command:*', () => {
  console.error(chalk.red(`\n  Unknown command: ${program.args.join(' ')}`));
  program.outputHelp();
  process.exit(1);
});

program.parse(process.argv);

if (!process.argv.slice(2).length) {
  program.outputHelp();
}
