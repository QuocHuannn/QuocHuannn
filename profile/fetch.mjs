// Saves the public contribution history of config.username to data/github.json.
import { readFile, writeFile } from 'node:fs/promises';

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set: keeping the saved data in data/github.json.');
  process.exit(0);
}

const at = (path) => new URL(path, import.meta.url);
const { username } = JSON.parse(await readFile(at('config.json')));

const query = async (body) => {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'user-agent': username },
    body: JSON.stringify({ query: body, variables: { login: username } }),
  });
  const result = await response.json();
  if (!response.ok || result.errors) throw new Error(`GitHub API: ${JSON.stringify(result.errors ?? result)}`);
  return result.data.user;
};

const { contributionsCollection: recent } = await query(`query($login: String!) { user(login: $login) {
  contributionsCollection { contributionYears contributionCalendar {
    totalContributions weeks { contributionDays { date contributionCount } }
  } } } }`);

const yearly = await query(`query($login: String!) { user(login: $login) {
  ${recent.contributionYears.map((year) => `y${year}: contributionsCollection(from: "${year}-01-01T00:00:00Z", to: "${year}-12-31T23:59:59Z") {
    contributionCalendar { totalContributions } }`).join('\n')}
} }`);

const calendar = recent.contributionCalendar;
await writeFile(at('data/github.json'), JSON.stringify({
  total: calendar.totalContributions,
  years: Object.fromEntries(recent.contributionYears.toSorted().map((year) => [year, yearly[`y${year}`].contributionCalendar.totalContributions])),
  weeks: calendar.weeks.map((week) => week.contributionDays.map((day) => [day.date, day.contributionCount])),
}) + '\n');
console.log(`Saved ${calendar.totalContributions} contributions across ${recent.contributionYears.length} years.`);
