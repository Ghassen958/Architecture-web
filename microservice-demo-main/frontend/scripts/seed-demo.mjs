import { randomBytes } from 'node:crypto';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const stateFile = fileURLToPath(new URL('../.demo-seed.local.json', import.meta.url));
const base = (process.env.MOSAIC_GATEWAY || 'http://192.168.33.10:9090').replace(/\/$/, '');
const plan = [
  { name: 'Portail client', tasks: ['Préparer les maquettes', 'Créer le parcours de connexion', 'Tester le formulaire de contact'] },
  { name: 'Application mobile', tasks: ['Définir la navigation', 'Préparer les écrans principaux', 'Vérifier l’affichage mobile'] },
  { name: 'Suivi des livraisons', tasks: ['Lister les étapes de livraison', 'Créer la vue de suivi', 'Valider les données affichées'] },
];

let state;
try {
  state = JSON.parse(await readFile(stateFile, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const suffix = randomBytes(5).toString('hex');
  state = {
    email: 'mosaic-demo-' + suffix + '@example.invalid',
    password: randomBytes(24).toString('base64url'),
    registrationStarted: false,
    accountId: '',
    projects: {},
  };
  await writeFile(stateFile, JSON.stringify(state, null, 2), { flag: 'wx', mode: 0o600 });
}

async function save() {
  await writeFile(stateFile + '.tmp', JSON.stringify(state, null, 2), { mode: 0o600 });
  await rename(stateFile + '.tmp', stateFile);
}

async function post(path, body, token) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error(path + ' : HTTP ' + response.status);
  return response.json();
}

try {
  let account;
  if (!state.registrationStarted) {
    state.registrationStarted = true;
    await save();
    account = await post('/v1/user/register', { name: 'Équipe démo Mosaic', email: state.email, password: state.password });
  } else {
    account = await post('/v1/user/login', { email: state.email, password: state.password });
  }
  if (!account.id || !account.token) throw new Error('Réponse de compte incomplète.');
  state.accountId = account.id;
  await save();
  for (const item of plan) {
    let project = state.projects[item.name];
    if (!project) {
      const name = item.name + ' · Démo ' + state.email.split('@')[0].slice(-6);
      const created = await post('/v1/project/create', { name }, account.token);
      if (!created.id) throw new Error('Réponse de projet incomplète.');
      project = state.projects[item.name] = { id: created.id, tasks: {} };
      await save();
    }
    for (const name of item.tasks) {
      if (project.tasks[name]) continue;
      const task = await post('/v1/task/create', {
        name, projectId: project.id, assignedUserId: account.id, tagId: '',
      }, account.token);
      if (!task.id) throw new Error('Réponse de tâche incomplète.');
      project.tasks[name] = task.id;
      await save();
    }
    console.log('Projet prêt : ' + item.name);
  }
  console.log('Jeu de démonstration terminé. Identifiants locaux : ' + stateFile);
} catch (error) {
  console.error('Initialisation interrompue : ' + error.message);
  console.error('État conservé dans ' + stateFile + '. Vérifier les créations avant de relancer après un délai dépassé.');
  process.exitCode = 1;
}
