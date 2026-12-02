#!/usr/bin/env node
// Row-level security checks for chat access (supabase/migrations/20261202130000_chat_access_per_website.sql).
//
// Runs 32 cases as real identities (JWT claims + role) inside rolled-back transactions, so the
// database is left unchanged. Needs the local stack with the seed data: `supabase db reset`.
// Usage: pnpm test:rls   (or: node supabase/tests/check-chat-access.cjs)
// The database container is supabase_db_<project_id>; project_id comes from supabase/config.toml.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const projectId = (fs.readFileSync(path.join(__dirname, '..', 'config.toml'), 'utf8').match(/^project_ids*=s*"([^"]+)"/m) || [])[1] || 'livespark';
const DB_CONTAINER = 'supabase_db_' + projectId;
const JOHN = '22222222-2222-2222-2222-222222222222', SARAH = '44444444-4444-4444-4444-444444444444', MIKE = '99999999-9999-9999-9999-999999999999';
const OLIVIA = 'a1a1a1a1-0000-4000-8000-000000000001', PRIYA = 'a1a1a1a1-0000-4000-8000-000000000004';
const OLIVIA_V = 'b2b2b2b2-0000-4000-8000-000000000001', PRIYA_V = 'b2b2b2b2-0000-4000-8000-000000000004';
const S = { a: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', b: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', c: 'cccccccc-cccc-cccc-cccc-cccccccccccc', d: 'dddddddd-dddd-dddd-dddd-dddddddddddd' };
const asUser = (sub, anon = false) => `select set_config('request.jwt.claims', '{"sub":"${sub}","role":"authenticated","is_anonymous":${anon}}', true); set local role authenticated;`;
const asAnon = `select set_config('request.jwt.claims', '{"role":"anon"}', true); set local role anon;`;
function run(label, setup, sql, expect) {
  const script = `\\set ON_ERROR_STOP 0\nbegin;\n${setup}\n${sql};\nrollback;\n`;
  const r = spawnSync('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-t', '-A', '-q'], { input: script });
  const out = r.stdout.toString() + '\n' + r.stderr.toString();
  const lines = out.split('\n').map(s => s.trim()).filter(s => s && !/^(BEGIN|ROLLBACK|SET)$/.test(s) && !/^\{.*\}$/.test(s) && !s.startsWith('{"'));
  const got = lines.filter(l => !l.startsWith('psql:')).join(' ') || (lines.find(l => /ERROR/.test(l)) || '').replace(/^psql:<stdin>:\d+: /, '');
  const err = lines.find(l => /ERROR/.test(l));
  const actual = err ? 'ERROR: ' + err.replace(/^.*ERROR:\s*/, '').slice(0, 70) : got;
  const ok = typeof expect === 'function' ? expect(actual) : actual === expect;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(62)} ${actual}`);
  return ok;
}
const sites = "select coalesce(string_agg(distinct left(website_id::text, 4), ',' order by left(website_id::text, 4)), 'none') from chat_sessions";
const msgSessions = "select coalesce(string_agg(distinct left(session_id::text, 4), ',' order by left(session_id::text, 4)), 'none') from chat_messages";
const isErr = a => a.startsWith('ERROR');
let pass = 0, total = 0; const t = (...args) => { total++; if (run(...args)) pass++; };
console.log('--- reads');
t('John (owns 1111, 5555) sees sessions on sites', asUser(JOHN), sites, '1111,5555');
t('John sees messages of sessions', asUser(JOHN), msgSessions, 'aaaa,bbbb,dddd');
t('Sarah (owns 3333) sees sessions on sites', asUser(SARAH), sites, '3333');
t('Sarah sees messages of sessions', asUser(SARAH), msgSessions, 'cccc');
t('Mike (owns nothing, unassigned) sees sessions', asUser(MIKE), sites, 'none');
t('Mike assigned to John\'s chat bbbb sees only that session', `update chat_sessions set agent_id = '${MIKE}' where id = '${S.b}'; ${asUser(MIKE)}`, "select coalesce(string_agg(left(id::text,4), ','), 'none') from chat_sessions", 'bbbb');
t('Mike (assigned) sees only that chat\'s messages', `update chat_sessions set agent_id = '${MIKE}' where id = '${S.b}'; ${asUser(MIKE)}`, msgSessions, 'bbbb');
t('Visitor Olivia sees only her own session', asUser(OLIVIA, true), "select coalesce(string_agg(left(id::text,4), ','), 'none') from chat_sessions", 'aaaa');
t('Visitor Olivia sees only her own messages', asUser(OLIVIA, true), msgSessions, 'aaaa');
t('Visitor Olivia sees only her own visitor record', asUser(OLIVIA, true), "select string_agg(name, ',') from visitors", 'Olivia Bennett');
t('John sees visitors on his websites only', asUser(JOHN), "select string_agg(name, ',' order by name) from visitors", 'Lucas Moreau,Olivia Bennett,Priya Nair');
t('Plain anon key sees sessions/messages/visitors', asAnon, "select (select count(*) from chat_sessions) || '/' || (select count(*) from chat_messages) || '/' || (select count(*) from visitors)", '0/0/0');
console.log('--- writes that must be refused');
t('John updates Sarah\'s chat cccc', asUser(JOHN), `with u as (update chat_sessions set status = 'active' where id = '${S.c}' returning 1) select count(*) || ' rows' from u`, '0 rows');
t('Sarah closes John\'s chat aaaa', asUser(SARAH), `with u as (update chat_sessions set status = 'closed' where id = '${S.a}' returning 1) select count(*) || ' rows' from u`, '0 rows');
t('Visitor Olivia updates her own session', asUser(OLIVIA, true), `with u as (update chat_sessions set status = 'closed' where id = '${S.a}' returning 1) select count(*) || ' rows' from u`, '0 rows');
t('Assigned agent Mike moves chat to Sarah\'s website', `update chat_sessions set agent_id = '${MIKE}' where id = '${S.b}'; ${asUser(MIKE)}`, `update chat_sessions set website_id = '33333333-3333-3333-3333-333333333333' where id = '${S.b}'`, isErr);
t('Owner John relinks a chat to another visitor', asUser(JOHN), `update chat_sessions set visitor_uuid = '${PRIYA_V}' where id = '${S.a}'`, isErr);
t('Visitor Olivia posts into Priya\'s chat dddd', asUser(OLIVIA, true), `insert into chat_messages (session_id, sender_type, sender_id, content) values ('${S.d}', 'visitor', 'anonymous', 'x')`, isErr);
t('Visitor Olivia posts as an agent', asUser(OLIVIA, true), `insert into chat_messages (session_id, sender_type, sender_id, content) values ('${S.a}', 'agent', '${OLIVIA}', 'x')`, isErr);
t('Visitor Olivia starts a chat as Priya\'s visitor', asUser(OLIVIA, true), `insert into chat_sessions (website_id, visitor_id, visitor_uuid) values ('11111111-1111-1111-1111-111111111111', 'x', '${PRIYA_V}')`, isErr);
t('Visitor starts a chat with no visitor record', asUser(OLIVIA, true), `insert into chat_sessions (website_id, visitor_id) values ('11111111-1111-1111-1111-111111111111', 'x')`, isErr);
t('Visitor Olivia posts into her own closed chat', `update chat_sessions set status = 'closed' where id = '${S.a}'; ${asUser(OLIVIA, true)}`, `insert into chat_messages (session_id, sender_type, sender_id, content) values ('${S.a}', 'visitor', 'anonymous', 'x')`, isErr);
t('John posts into Sarah\'s chat cccc', asUser(JOHN), `insert into chat_messages (session_id, sender_type, sender_id, content) values ('${S.c}', 'agent', '${JOHN}', 'x')`, isErr);
t('John posts pretending to be Sarah', asUser(JOHN), `insert into chat_messages (session_id, sender_type, sender_id, content) values ('${S.a}', 'agent', '${SARAH}', 'x')`, isErr);
t('Plain anon key starts a chat', asAnon, `insert into chat_sessions (website_id, visitor_id) values ('11111111-1111-1111-1111-111111111111', 'x')`, isErr);
t('Plain anon key registers a visitor', asAnon, `insert into visitors (name, email) values ('X', 'x@example.com')`, isErr);
console.log('--- writes that must work');
t('Visitor Olivia posts into her own open chat', asUser(OLIVIA, true), `with i as (insert into chat_messages (session_id, sender_type, sender_id, content) values ('${S.a}', 'visitor', 'anonymous', 'hi') returning 1) select count(*) || ' row' from i`, '1 row');
t('Visitor Olivia starts a new chat as herself', asUser(OLIVIA, true), `with i as (insert into chat_sessions (website_id, visitor_id, visitor_uuid) values ('33333333-3333-3333-3333-333333333333', 'x', '${OLIVIA_V}') returning 1) select count(*) || ' row' from i`, '1 row');
t('John accepts waiting chat bbbb', asUser(JOHN), `with u as (update chat_sessions set agent_id = '${JOHN}', status = 'active' where id = '${S.b}' returning 1) select count(*) || ' rows' from u`, '1 rows');
t('John replies in his chat as himself', asUser(JOHN), `with i as (insert into chat_messages (session_id, sender_type, sender_id, content) values ('${S.a}', 'agent', '${JOHN}', 'ok') returning 1) select count(*) || ' row' from i`, '1 row');
t('Assigned agent Mike replies in chat bbbb', `update chat_sessions set agent_id = '${MIKE}' where id = '${S.b}'; ${asUser(MIKE)}`, `with i as (insert into chat_messages (session_id, sender_type, sender_id, content) values ('${S.b}', 'agent', '${MIKE}', 'ok') returning 1) select count(*) || ' row' from i`, '1 row');
t('A message bumps the session updated_at (trigger)', `update chat_sessions set updated_at = now() - interval '1 day' where id = '${S.a}'; ${asUser(OLIVIA, true)} insert into chat_messages (session_id, sender_type, sender_id, content) values ('${S.a}', 'visitor', 'anonymous', 'bump'); reset role;`, `select (updated_at > now() - interval '1 minute')::text from chat_sessions where id = '${S.a}'`, 'true');
console.log(`\n${pass}/${total} checks passed`);
process.exit(pass === total ? 0 : 1);
