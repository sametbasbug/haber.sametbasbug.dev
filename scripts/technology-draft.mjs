/** Offline validation and disposable, same-user handoff. No publication or credentials. */
import { randomUUID } from 'node:crypto';
import {
  closeSync, linkSync, lstatSync, mkdtempSync, openSync, readFileSync, readdirSync,
  rmdirSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { validateTechnologyArticle } from '../worker/src/technology-contract.ts';

const LIMIT = 160 * 1024;
const PREFIX = '/tmp/equinox-haber-';
const SLOT = /^[a-z0-9][a-z0-9-]{0,47}$/;
const TOPICS = ['tarih', 'erisim', 'ulke', 'ortam'];

function check(ok, message) {
  if (!ok) throw new Error(message);
}

async function input() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    check(size <= LIMIT, 'Girdi 160 KiB sınırını aşıyor.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new Error('stdin üzerinden tek bir JSON nesnesi bekleniyor.');
  }
}

function articleInput(value) {
  const { errors, article } = validateTechnologyArticle(value);
  check(article, errors.join('\n'));
  const { metin, kategori, kaynaklar, gorsel } = article;
  return { metin, kategori, kaynaklar, ...(gorsel && { gorsel }) };
}

function fields(obj, keys) {
  return obj && typeof obj === 'object' && !Array.isArray(obj)
    && Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key));
}

function note(value) {
  return typeof value === 'string' && value.trim() && value.length <= 1000;
}

function textOnly(value) {
  const article = articleInput(value);
  check(!article.gorsel, 'Görseli yayın aşamasında Iris ekler.');
  return article;
}

function submission(value) {
  check(fields(value, ['haber', 'kanitlar']) && fields(value.kanitlar, TOPICS),
    'haber ve kanitlar (tarih, erisim, ulke, ortam) gerekli.');
  const haber = textOnly(value.haber);
  for (const topic of TOPICS) {
    const item = value.kanitlar[topic];
    check(fields(item, ['kaynak', 'bolum', 'bulgu']) && Number.isInteger(item.kaynak)
      && item.kaynak >= 1 && item.kaynak <= haber.kaynaklar.length && note(item.bolum) && note(item.bulgu),
      topic + ': geçerli kaynak numarası (1 tabanlı), bolum ve bulgu gerekli.');
  }
  return { haber, kanitlar: value.kanitlar };
}

function privateEntry(path, directory = false) {
  const stat = lstatSync(path);
  check(stat.uid === process.getuid() && !(stat.mode & 0o077)
    && (directory ? stat.isDirectory() : stat.isFile() && stat.size <= LIMIT),
    'Özel kuyruk dizini veya dosyası geçersiz.');
}

function read(path) {
  privateEntry(path);
  return JSON.parse(readFileSync(path, 'utf8'));
}

// link() exposes a complete file in one step and refuses to replace another writer's entry.
function save(path, value) {
  const data = JSON.stringify(value);
  check(Buffer.byteLength(data) <= LIMIT, 'Kayıt 160 KiB sınırını aşıyor.');
  const temp = path + '.' + randomUUID() + '.part';
  const fd = openSync(temp, 'wx', 0o600);
  try {
    writeFileSync(fd, data);
    linkSync(temp, path);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('Bu kimlik için kayıt zaten var.');
    throw error;
  } finally {
    closeSync(fd);
    unlinkSync(temp);
  }
}

async function queue(args) {
  const [command, code, id] = args;
  if (command === 'yeni' && args.length === 1) return mkdtempSync(PREFIX).slice(PREFIX.length);
  check(code && /^[a-zA-Z0-9]{6}$/.test(code), 'Geçersiz kuyruk kodu. Yeni kuyruk için: yeni');
  const dir = PREFIX + code;
  privateEntry(dir, true);
  const draft = key => dir + '/' + key + '.taslak.json';
  const review = key => dir + '/' + key + '.karar.json';

  if (args.length === 2 && ['liste', 'oku', 'kapat'].includes(command)) {
    const files = readdirSync(dir).sort();
    if (command === 'kapat') {
      for (const file of files) {
        check(SLOT.test(file.split('.')[0]) && /^[^.]+\.(taslak|karar)\.json$/.test(file),
          'Kuyrukta beklenmeyen dosya var veya yazım sürüyor.');
        privateEntry(dir + '/' + file);
      }
      for (const file of files) unlinkSync(dir + '/' + file);
      rmdirSync(dir);
      return { durum: 'kapandi' };
    }
    const names = new Set(files);
    for (const file of files) {
      if (!file.endsWith('.taslak.json')) continue;
      const key = file.slice(0, -'.taslak.json'.length);
      check(SLOT.test(key), 'Geçersiz kayıt kimliği.');
      const reviewed = names.has(key + '.karar.json');
      if (command === 'liste') {
        console.log(JSON.stringify({ id: key, durum: reviewed ? read(review(key)).durum : 'hazir' }));
      } else if (!reviewed) {
        console.log(JSON.stringify({ id: key, ...submission(read(draft(key))) }));
      }
    }
    return;
  }

  check(args.length === 3 && SLOT.test(id), 'Komut, kuyruk kodu ve geçerli kayıt kimliği gerekli.');
  if (command === 'al') {
    const decision = read(review(id));
    check(decision.durum === 'onayli', 'Bu haber onaylanmadı.');
    return textOnly(decision.haber);
  }
  if (command === 'teslim') {
    save(draft(id), submission(await input()));
    return { id, durum: 'hazir' };
  }
  const value = submission(read(draft(id)));
  if (command === 'oku') {
    const decision = readdirSync(dir).includes(id + '.karar.json') ? read(review(id)) : null;
    return { id, ...value, durum: decision?.durum ?? 'hazir', not: decision?.not };
  }
  if (command === 'onayla' || command === 'onayla-duzeltilmis') {
    const haber = command === 'onayla' ? value.haber : textOnly(await input());
    save(review(id), { durum: 'onayli', haber });
    return { id, durum: 'onayli' };
  }
  check(command === 'beklet', 'Geçersiz kuyruk komutu.');
  const reason = await input();
  check(fields(reason, ['not']) && note(reason.not), 'Bekletme gerekçesini not alanında belirtin.');
  save(review(id), { durum: 'beklemede', not: reason.not });
  return { id, durum: 'beklemede' };
}

try {
  const args = process.argv.slice(2);
  check(!args.length || args[0] === 'kuyruk', 'Geçersiz komut.');
  const result = args.length ? await queue(args.slice(1)) : articleInput(await input());
  if (result !== undefined) console.log(typeof result === 'string' ? result : JSON.stringify(result));
} catch (error) {
  console.error(error.code === 'ENOENT' ? 'Kuyruk, taslak veya karar bulunamadı.' : error.message);
  process.exitCode = 1;
}
