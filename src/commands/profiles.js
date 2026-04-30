// src/commands/profiles.js
//
// TRD Profile Commands:
//   insighta profiles list [--gender male] [--country NG] [--age-group adult]
//                          [--min-age 25] [--max-age 40]
//                          [--sort-by age] [--order desc]
//                          [--page 2] [--limit 20]
//   insighta profiles get <id>
//   insighta profiles search "young males from nigeria"
//   insighta profiles create --name "Harriet Tubman"
//   insighta profiles export --format csv [--gender male] [--country NG]
//
// TRD expects:
//   - Structured table output with loader while fetching
//   - Saves exported CSV to current working directory

import chalk from 'chalk';
import ora from 'ora';
import { table } from 'table';
import fs from 'fs';
import path from 'path';
import apiClient from '../utils/apiClient.js';

// ---------------------------------------------------------------------------
// LIST PROFILES
// ---------------------------------------------------------------------------
export async function listProfiles(options) {
  const spinner = ora('Fetching profiles...').start();

  try {
    const params = {};
    if (options.gender) params.gender = options.gender;
    if (options.country) params.country_id = options.country;
    if (options.ageGroup) params.age_group = options.ageGroup;
    if (options.minAge) params.min_age = options.minAge;
    if (options.maxAge) params.max_age = options.maxAge;
    if (options.sortBy) params.sort_by = options.sortBy;
    if (options.order) params.order = options.order;
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;

    const res = await apiClient.get('/profiles', { params });
    spinner.stop();

    const { data, total, page, total_pages, links } = res.data;

    if (data.length === 0) {
      console.log(chalk.yellow('\n  No profiles found\n'));
      return;
    }

    printProfileTable(data);

    console.log(chalk.gray(
      `\n  Page ${page}/${total_pages} · ${total} total results`
    ));
    if (links.next) console.log(chalk.gray(`  Next: --page ${page + 1}`));
    console.log();
  } catch (err) {
    spinner.fail('Failed to fetch profiles');
    handleError(err);
  }
}

// ---------------------------------------------------------------------------
// GET SINGLE PROFILE
// ---------------------------------------------------------------------------
export async function getProfile(id) {
  const spinner = ora(`Fetching profile ${id}...`).start();

  try {
    const res = await apiClient.get(`/profiles/${id}`);
    spinner.stop();
    const p = res.data.data;

    console.log('\n' + chalk.bold.white('─────────────────────────────────────'));
    console.log(`  ${chalk.bold.white(p.name)}`);
    console.log(chalk.gray('─────────────────────────────────────'));
    console.log(`  ${chalk.dim('ID:')}          ${chalk.gray(p.id)}`);
    console.log(`  ${chalk.dim('Gender:')}      ${chalk.cyan(p.gender ?? '—')} ${p.gender_probability ? chalk.gray(`(${(p.gender_probability * 100).toFixed(0)}%)`) : ''}`);
    console.log(`  ${chalk.dim('Age:')}         ${chalk.yellow(p.age ?? '—')} ${p.age_group ? chalk.gray(`(${p.age_group})`) : ''}`);
    console.log(`  ${chalk.dim('Country:')}     ${chalk.green(p.country_name ?? '—')} ${p.country_id ? chalk.gray(`[${p.country_id}]`) : ''} ${p.country_probability ? chalk.gray(`(${(p.country_probability * 100).toFixed(0)}%)`) : ''}`);
    console.log(`  ${chalk.dim('Created:')}     ${chalk.gray(p.created_at)}`);
    console.log(chalk.gray('─────────────────────────────────────\n'));
  } catch (err) {
    spinner.fail(`Profile not found: ${id}`);
    handleError(err);
  }
}

// ---------------------------------------------------------------------------
// SEARCH (Natural Language)
// ---------------------------------------------------------------------------
export async function searchProfiles(query, options = {}) {
  const spinner = ora(`Searching: "${query}"...`).start();

  try {
    const params = { q: query };
    if (options.page) params.page = options.page;
    if (options.limit) params.limit = options.limit;

    const res = await apiClient.get('/profiles/search', { params });
    spinner.stop();

    const { data, total, page, total_pages } = res.data;

    if (data.length === 0) {
      console.log(chalk.yellow(`\n  No profiles matched: "${query}"\n`));
      return;
    }

    console.log(chalk.dim(`\n  Results for: "${query}"\n`));
    printProfileTable(data);
    console.log(chalk.gray(`\n  Page ${page}/${total_pages} · ${total} results\n`));
  } catch (err) {
    spinner.fail('Search failed');
    handleError(err);
  }
}

// ---------------------------------------------------------------------------
// CREATE PROFILE (admin only)
// ---------------------------------------------------------------------------
export async function createProfile(options) {
  if (!options.name) {
    console.error(chalk.red('\n  --name is required\n'));
    process.exit(1);
  }

  const spinner = ora(`Creating profile for "${options.name}"...`).start();

  try {
    const res = await apiClient.post('/profiles', { name: options.name });
    spinner.succeed('Profile created!');
    const p = res.data.data;
    console.log(chalk.green(`\n  ✓ ${p.name} (ID: ${chalk.bold(p.id)})`));
    console.log(chalk.gray(`    Gender: ${p.gender ?? '?'} · Age: ${p.age ?? '?'} · Country: ${p.country_name ?? '?'}\n`));
  } catch (err) {
    spinner.fail('Failed to create profile');
    handleError(err);
  }
}

// ---------------------------------------------------------------------------
// EXPORT CSV
// TRD: saves to current working directory
// ---------------------------------------------------------------------------
export async function exportProfiles(options) {
  if (options.format !== 'csv') {
    console.error(chalk.red('\n  Only --format csv is supported\n'));
    process.exit(1);
  }

  const spinner = ora('Exporting profiles as CSV...').start();

  try {
    const params = { format: 'csv' };
    if (options.gender) params.gender = options.gender;
    if (options.country) params.country_id = options.country;
    if (options.ageGroup) params.age_group = options.ageGroup;

    const res = await apiClient.get('/profiles/export', {
      params,
      responseType: 'text',
    });

    // Save to current working directory (TRD requirement)
    const timestamp = new Date().toISOString().split('T')[0];
    const filename = `profiles_${timestamp}.csv`;
    const outputPath = path.join(process.cwd(), filename);

    fs.writeFileSync(outputPath, res.data);
    spinner.succeed(`CSV saved to: ${chalk.bold(outputPath)}`);
  } catch (err) {
    spinner.fail('Export failed');
    handleError(err);
  }
}

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

/**
 * Print profiles as a formatted table.
 * TRD: "structured table"
 */
function printProfileTable(profiles) {
  const rows = [
    // Header
    ['Name', 'Gender', 'Age', 'Age Group', 'Country', 'Prob'].map(h =>
      chalk.bold.dim(h.toUpperCase())
    ),
    // Data rows
    ...profiles.map(p => [
      chalk.white(p.name),
      p.gender === 'male' ? chalk.blue(p.gender ?? '—')
                          : chalk.magenta(p.gender ?? '—'),
      chalk.yellow(p.age?.toString() ?? '—'),
      chalk.gray(p.age_group ?? '—'),
      chalk.green(p.country_name ?? '—'),
      chalk.dim(p.country_probability ? `${(p.country_probability * 100).toFixed(0)}%` : '—'),
    ]),
  ];

  console.log('\n' + table(rows, {
    border: {
      topBody: '─', topJoin: '┬', topLeft: '┌', topRight: '┐',
      bottomBody: '─', bottomJoin: '┴', bottomLeft: '└', bottomRight: '┘',
      bodyLeft: '│', bodyRight: '│', bodyJoin: '│',
      joinBody: '─', joinLeft: '├', joinRight: '┤', joinJoin: '┼',
    },
  }));
}

/**
 * User-friendly error messages for common HTTP errors.
 */
function handleError(err) {
  if (err.response) {
    const { status, data } = err.response;
    const msg = data?.message || data?.error || 'Unknown error';
    if (status === 401) {
      console.error(chalk.red('\n  Not authenticated. Run: insighta login\n'));
    } else if (status === 403) {
      console.error(chalk.red(`\n  Permission denied: ${msg}\n`));
    } else if (status === 404) {
      console.error(chalk.red(`\n  Not found\n`));
    } else if (status === 429) {
      console.error(chalk.yellow(`\n  Rate limited. Slow down and retry.\n`));
    } else {
      console.error(chalk.red(`\n  Error ${status}: ${msg}\n`));
    }
  } else {
    console.error(chalk.red(`\n  Network error: ${err.message}`));
    console.error(chalk.gray('  Is the backend running? Set INSIGHTA_API if using a custom URL.\n'));
  }
  process.exit(1);
}
