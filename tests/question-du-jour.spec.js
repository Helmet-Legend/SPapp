// Question du jour : carte d'accueil, rotation sans doublon, rappel des erreurs, série, réglage.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./outils');

const CLE = 'vulcain.qdj';
const donnees = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'questions.json'), 'utf8'));
const nav = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'navigation.json'), 'utf8'));
const questions = donnees.questions;

function jourDecale(n) {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
async function ecrireEtat(page, etat) {
    await page.evaluate(([c, e]) => localStorage.setItem(c, JSON.stringify(e)), [CLE, etat]);
}
async function lireEtat(page) {
    return page.evaluate(c => JSON.parse(localStorage.getItem(c) || 'null'), CLE);
}
async function recharger(page) {
    await page.reload();
    await expect(page.locator('#navHome .nav-acc').first()).toBeVisible();
}
async function repondre(page, bonne) {
    const q = await questionAffichee(page);
    const texte = bonne ? q.choix[q.bonne] : q.choix.find((_, i) => i !== q.bonne);
    await page.locator('.qdj-choix-btn', { hasText: texte }).first().click();
    return q;
}
async function questionAffichee(page) {
    const texte = (await page.locator('.qdj-q').textContent()).trim();
    return questions.find(q => q.q === texte);
}

test('banque : au moins 60 questions bien formées, fiches existantes, identifiants uniques', () => {
    const ids = new Set(nav.pages.map(p => p.id));
    expect(questions.length).toBeGreaterThanOrEqual(60);
    expect(new Set(questions.map(q => q.id)).size).toBe(questions.length);
    for (const q of questions) {
        expect(q.choix, q.id).toHaveLength(4);
        expect(new Set(q.choix).size, q.id + ' : choix identiques').toBe(4);
        expect(q.bonne, q.id).toBeGreaterThanOrEqual(0);
        expect(q.bonne, q.id).toBeLessThan(4);
        expect(q.explication.length, q.id).toBeGreaterThan(20);
        expect(ids.has(q.fiche), q.id + ' : fiche ' + q.fiche).toBe(true);
    }
});

test('la carte s\'affiche sur l\'accueil avec 4 choix, sans erreur JavaScript', async ({ app }) => {
    await expect(app.locator('#qdj .qdj')).toBeVisible();
    await expect(app.locator('.qdj-choix-btn')).toHaveCount(4);
    expect(await questionAffichee(app)).toBeTruthy();
    expect(app.erreurs).toEqual([]);
});

test('bonne réponse : verdict, explication, fiche liée, série à 1, puis carte compacte au rechargement', async ({ app }) => {
    const q = await repondre(app, true);
    await expect(app.locator('.qdj-verdict')).toHaveText('Bonne réponse !');
    await expect(app.locator('.qdj-expl')).toHaveText(q.explication);
    await expect(app.locator('.qdj-serie')).toContainText('1 jour');
    await expect(app.locator('.qdj-choix-btn.qdj-bon')).toHaveCount(1);
    await expect(app.locator('.qdj-choix-btn').first()).toBeDisabled();
    await recharger(app);
    await expect(app.locator('.qdj-compact')).toContainText('Revenez demain');
    await expect(app.locator('.qdj-choix-btn')).toHaveCount(0);
    await app.click('#qdj .qdj-btn:has-text("Revoir la réponse")');
    await expect(app.locator('.qdj-expl')).toHaveText(q.explication);
    await app.click('.qdj-btn-fiche');
    expect(await app.evaluate(() => document.querySelector('.module.active').id)).toBe(q.fiche);
});

test('la série continue d\'un jour à l\'autre et repart à 1 après une pause', async ({ app }) => {
    await ecrireEtat(app, { jour: jourDecale(-1), id: questions[0].id, repondu: true, serie: 4, derniere: jourDecale(-1) });
    await recharger(app);
    await expect(app.locator('.qdj-serie')).toContainText('4 jours');
    await repondre(app, true);
    await expect(app.locator('.qdj-serie')).toContainText('5 jours');
    await ecrireEtat(app, { jour: jourDecale(-5), id: questions[0].id, repondu: true, serie: 9, derniere: jourDecale(-5) });
    await recharger(app);
    await expect(app.locator('.qdj-serie')).toHaveCount(0);
    await repondre(app, true);
    await expect(app.locator('.qdj-serie')).toContainText('1 jour');
});

test('une réponse fausse programme un seul rappel à J+10, et il disparaît dès qu\'on y répond juste', async ({ app }) => {
    await repondre(app, false);
    await expect(app.locator('.qdj-verdict')).toHaveText('Pas tout à fait.');
    await expect(app.locator('.qdj-choix-btn.qdj-faux')).toHaveCount(1);
    await expect(app.locator('.qdj-choix-btn.qdj-bon')).toHaveCount(1);
    await expect(app.locator('.qdj-rappel')).toContainText('une fois');
    const etat = await lireEtat(app);
    const id = etat.id;
    expect(etat.erreurs[id].due).toBe(jourDecale(10));
    // Le jour de l'échéance : la question ratée est reposée en priorité
    etat.jour = jourDecale(-1);
    etat.erreurs[id].due = jourDecale(0);
    await ecrireEtat(app, etat);
    await recharger(app);
    expect((await questionAffichee(app)).id).toBe(id);
    // Une seule bonne réponse suffit : plus de rappel
    await repondre(app, true);
    const e = await lireEtat(app);
    expect(e.erreurs[id]).toBeUndefined();
});

test('ratée une 2e fois, la question revient 14 jours plus tard ; jamais deux rappels deux jours de suite', async ({ app }) => {
    const [a, b] = questions;
    const hier = jourDecale(-1);
    // a et b sont dues, la veille n'était pas un rappel : on pose a, et b attend le lendemain
    await ecrireEtat(app, { jour: hier, id: questions[2].id, repondu: true, derniere: hier, serie: 1,
        erreurs: { [a.id]: { echecs: 1, bons: 0, due: jourDecale(-2) }, [b.id]: { echecs: 1, bons: 0, due: jourDecale(-1) } } });
    await recharger(app);
    expect((await questionAffichee(app)).id).toBe(a.id);
    await repondre(app, false);
    expect((await lireEtat(app)).erreurs[a.id].due).toBe(jourDecale(14));
    // Lendemain : la veille était un rappel, donc on repart sur la file normale, pas sur b
    const e = await lireEtat(app);
    e.jour = hier;
    e.derniereRevue = hier;
    await ecrireEtat(app, e);
    await recharger(app);
    expect((await questionAffichee(app)).id).not.toBe(b.id);
    // Le surlendemain : b est toujours due et repasse en priorité
    const e2 = await lireEtat(app);
    e2.jour = hier;
    e2.derniereRevue = jourDecale(-2);
    await ecrireEtat(app, e2);
    await recharger(app);
    expect((await questionAffichee(app)).id).toBe(b.id);
});

test('rotation : la file contient chaque question une seule fois, et 6 jours de suite donnent 6 questions différentes', async ({ app }) => {
    // Le cycle entier : question du jour + file restante = toutes les questions, sans doublon
    const etat = await lireEtat(app);
    const cycle = [etat.id].concat(etat.file);
    expect(cycle).toHaveLength(questions.length);
    expect(new Set(cycle).size).toBe(questions.length);
    expect(cycle.slice().sort()).toEqual(questions.map(q => q.id).sort());
    // Six jours de suite : six questions différentes
    const vues = [];
    for (let i = 0; i < 6; i++) {
        vues.push((await questionAffichee(app)).id);
        const e = await lireEtat(app);
        e.jour = '2000-01-01';
        await ecrireEtat(app, e);
        await recharger(app);
    }
    expect(new Set(vues).size).toBe(6);
});

test('« Encore une » propose une autre question sans toucher à la série', async ({ app }) => {
    const du_jour = await questionAffichee(app);
    await repondre(app, true);
    await app.click('#qdj .qdj-btn:has-text("Encore une")');
    const autre = await questionAffichee(app);
    expect(autre.id).not.toBe(du_jour.id);
    await expect(app.locator('.qdj-titre')).toHaveText('Encore une question');
    await repondre(app, true);
    await expect(app.locator('.qdj-serie')).toContainText('1 jour');
    await app.click('#qdj .qdj-btn:has-text("Question du jour")');
    await expect(app.locator('.qdj-titre')).toHaveText('Question du jour');
});

test('masquer la carte : elle disparaît pour la session ; l\'interrupteur de Réglages la désactive', async ({ app }) => {
    await app.click('.qdj-fermer');
    await expect(app.locator('#qdj')).toBeHidden();
    await app.click('#reglagesBtn');
    await expect(app.locator('#qdjSwitch')).toHaveAttribute('aria-checked', 'true');
    await app.click('#qdjSwitch');
    await expect(app.locator('#qdjSwitch')).toHaveAttribute('aria-checked', 'false');
    await app.evaluate(() => sessionStorage.clear());
    await recharger(app);
    await expect(app.locator('#qdj')).toBeHidden();
    await app.click('#reglagesBtn');
    await app.click('#qdjSwitch');
    await app.evaluate(() => fermerReglages());
    await expect(app.locator('#qdj .qdj')).toBeVisible();
});

test('la carte reste lisible en thème sombre sur petit écran, sans débordement', async ({ app }) => {
    await app.setViewportSize({ width: 360, height: 740 });
    await app.evaluate(() => document.documentElement.setAttribute('data-theme', 'sombre'));
    await repondre(app, false);
    const debordement = await app.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(debordement).toBe(false);
});

test('la toute première question indique qu\'on peut désactiver les questions, puis l\'astuce disparaît', async ({ app }) => {
    await expect(app.locator('.qdj-astuce')).toContainText('désactiver');
    await expect(app.locator('.qdj-astuce')).toContainText('Réglages');
    await repondre(app, true);
    await expect(app.locator('.qdj-astuce')).toBeVisible();   // toujours là sur cette carte, réponse affichée
    await recharger(app);
    await app.click('#qdj .qdj-btn:has-text("Encore une")');
    await expect(app.locator('.qdj-astuce')).toHaveCount(0);
    await app.evaluate(() => localStorage.removeItem('vulcain.qdj'));
    await recharger(app);
    await app.click('.qdj-btn-desactiver');
    await expect(app.locator('#qdj')).toBeHidden();
    await app.click('#reglagesBtn');
    await expect(app.locator('#qdjSwitch')).toHaveAttribute('aria-checked', 'false');
});

test('banque : aucune question en double, et les 50 questions du lot 2 sont présentes', () => {
    const enonces = questions.map(q => q.q.trim().toLowerCase());
    expect(new Set(enonces).size).toBe(questions.length);
    expect(questions.filter(q => q.lot === 2)).toHaveLength(50);
    expect(questions.length).toBeGreaterThanOrEqual(170);
});

test('« Encore une » ne repose jamais deux fois la même question, ni celle du jour', async ({ app }) => {
    test.setTimeout(240000);   // 30 réponses enchaînées : plus lent sur les machines de CI
    const vues = [(await questionAffichee(app)).id];
    for (let i = 0; i < 30; i++) {
        await repondre(app, true);
        await app.click('#qdj .qdj-btn:has-text("Encore une")');
        vues.push((await questionAffichee(app)).id);
    }
    expect(new Set(vues).size).toBe(vues.length);
    // Les questions tirées sont retirées de la file : la file et les questions vues ne se recoupent pas
    const e = await lireEtat(app);
    expect(e.file.filter(id => vues.includes(id) && id !== vues[vues.length - 1])).toEqual([]);
});

test('au changement de cycle, les questions posées récemment passent en fin de file', async ({ app }) => {
    const tous = questions.map(q => q.id);
    const recents = tous.slice(0, 60);
    await ecrireEtat(app, { jour: jourDecale(-1), id: recents[0], repondu: true, file: [], recents, connues: tous });
    await recharger(app);
    const duJour = (await questionAffichee(app)).id;
    const e = await lireEtat(app);
    expect(recents).not.toContain(duJour);
    expect(e.file).toHaveLength(tous.length - 1);
    expect(new Set(e.file.concat(duJour)).size).toBe(tous.length);
    // les 60 questions récentes sont à la fin, la plus récente en tout dernier
    expect(e.file.slice(-60)).toEqual(recents.slice().reverse());
});

test('une mise à jour de la banque glisse les nouvelles questions dans la file en cours, une seule fois', async ({ app }) => {
    const anciennes = questions.filter(q => !q.lot).map(q => q.id);
    const nouvelles = questions.filter(q => q.lot === 2).map(q => q.id);
    // Appareil resté sur l'ancienne banque : question du jour faite, 20 questions restantes dans la file
    await ecrireEtat(app, { jour: jourDecale(0), id: anciennes[0], repondu: true, choisi: 0, file: anciennes.slice(1, 21) });
    await recharger(app);
    let e = await lireEtat(app);
    for (const id of nouvelles) expect(e.file).toContain(id);
    expect(e.file).toHaveLength(20 + nouvelles.length);
    expect(new Set(e.file).size).toBe(e.file.length);
    expect(e.file.slice(0, 40).some(id => nouvelles.includes(id))).toBe(true);   // mélangées, pas toutes à la fin
    expect(e.connues).toHaveLength(questions.length);
    const avant = e.file.slice();
    await recharger(app);
    e = await lireEtat(app);
    expect(e.file).toEqual(avant);
});

test('le lendemain, on évite de reprendre la fiche de la question de la veille', async ({ app }) => {
    const tous = questions.map(q => q.id);
    const a = questions.find(q => q.fiche === 'suap-rcp');
    const b = questions.find(q => q.fiche === a.fiche && q.id !== a.id);
    const c = questions.find(q => q.fiche !== a.fiche);
    await ecrireEtat(app, { jour: jourDecale(-1), id: a.id, repondu: true, file: [b.id, c.id], recents: [a.id], connues: tous });
    await recharger(app);
    expect((await questionAffichee(app)).id).toBe(c.id);
    expect((await lireEtat(app)).file).toEqual([b.id]);
});
