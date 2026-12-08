const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, timingSafeEqual } = require('node:crypto');
require('dotenv').config();

const root = __dirname;
const dataFile = path.join(root, 'data', 'fridge.json');
const exampleDataFile = path.join(root, 'data', 'fridge.example.json');
const cameraFile = path.join(root, 'data', 'latest-shelf.jpg');
const port = Number(process.env.PORT) || 4173;
const deviceKey = process.env.FROSTIQ_DEVICE_KEY;
const mimeTypes = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.jpg':'image/jpeg' };

const readData = () => {
  if (!fs.existsSync(dataFile)) fs.copyFileSync(exampleDataFile, dataFile);
  return JSON.parse(fs.readFileSync(dataFile, 'utf8'));
};
const writeData = data => fs.writeFileSync(dataFile, JSON.stringify(data, null, 2));
const daysUntil = date => Math.ceil((new Date(`${date}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86400000);
const enrich = item => ({ ...item, daysUntilExpiry: daysUntil(item.expiryDate) });
const send = (res, status, body) => { res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify(body)); };
const requestError = (message, statusCode) => Object.assign(new Error(message), { statusCode });
const parseBody = (req, maxBytes = 450000) => new Promise((resolve, reject) => {
  let raw = '';
  let tooLarge = false;
  req.on('data', chunk => {
    if (tooLarge) return;
    raw += chunk;
    if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
      tooLarge = true;
      reject(requestError('Payload too large', 413));
    }
  });
  req.on('end', () => {
    if (tooLarge) return;
    try {
      const body = raw ? JSON.parse(raw) : {};
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return reject(requestError('A JSON object is required.', 400));
      }
      resolve(body);
    } catch (error) {
      reject(requestError(error instanceof SyntaxError ? 'Invalid JSON.' : error.message, 400));
    }
  });
  req.on('error', reject);
});
const validItem = item => Boolean(item && typeof item === 'object' &&
  ['name','quantity','category','location','expiryDate'].every(k => typeof item[k] === 'string' && item[k].trim()) &&
  /^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate) &&
  !Number.isNaN(Date.parse(`${item.expiryDate}T00:00:00Z`)) &&
  new Date(`${item.expiryDate}T00:00:00Z`).toISOString().slice(0, 10) === item.expiryDate);
function safeEqual(a,b) { const x=Buffer.from(a||''); const y=Buffer.from(b||''); return x.length===y.length && timingSafeEqual(x,y); }
function deviceAuthorised(req) { return Boolean(deviceKey) && safeEqual(req.headers['x-frostiq-key'], deviceKey); }
function ensureIot(data) {
  data.iot ||= {
    deviceId:'esp32-fridge-01',
    temperature:null,
    humidity:null,
    doorOpen:null,
    energyKwh:null,
    energyLastSeen:null,
    lastSeen:null,
    lastCameraAt:null
  };
  return data.iot;
}
function getDashboard(data) {
  const items = data.items.map(enrich);
  const urgentCount = items.filter(i => i.daysUntilExpiry <= 3).length;
  const score = Math.max(40, Math.min(100, 100 - items.filter(i => i.daysUntilExpiry < 0).length * 20 - items.filter(i => i.daysUntilExpiry >= 0 && i.daysUntilExpiry <= 1).length * 7 - items.filter(i => i.daysUntilExpiry >= 2 && i.daysUntilExpiry <= 3).length * 3));
  const iot = ensureIot(data);
  const now = Date.now();
  const online = Boolean(iot.lastSeen && now - new Date(iot.lastSeen).getTime() < 90000);
  const cameraOnline = Boolean(iot.lastCameraAt && now - new Date(iot.lastCameraAt).getTime() < 660000);
  return {
    itemCount:items.length,
    urgentCount,
    freshnessScore:score,
    temperature:iot.lastSeen ? iot.temperature : null,
    energyKwh:iot.energyLastSeen ? iot.energyKwh : null,
    categoryCount:new Set(items.map(i => i.category)).size,
    impact:data.impact,
    iot:{
      ...iot,
      online,
      cameraOnline,
      cameraAvailable:cameraOnline,
      cameraSnapshot:fs.existsSync(cameraFile)
    }
  };
}
function getRecipes(items) { const names = items.map(i => i.name.toLowerCase()); const matches = needles => needles.filter(n => names.some(name => name.includes(n))).length; return [{id:'garden-pasta',title:'Golden garden pasta',minutes:20,calories:480,ingredients:['cherry tomatoes','baby spinach','Greek yogurt'],description:'A creamy comfort bowl that rescues your delicate greens and ripe tomatoes.',steps:['Boil your favourite pasta until just tender.','Sauté tomatoes in olive oil until they soften and release their juices.','Whisk yogurt with a splash of pasta water, then fold in spinach and pasta.','Finish with tomatoes, lemon zest and black pepper.']},{id:'cool-breakfast',title:'Berry yogurt breakfast jars',minutes:8,calories:310,ingredients:['Greek yogurt','berries','oats'],description:'Layered, bright and made for a no-rush morning.',steps:['Spoon yogurt into a jar or bowl.','Add any berries and a handful of oats.','Finish with nuts, seeds or honey if you have them.']},{id:'green-soup',title:'Silky green fridge soup',minutes:25,calories:220,ingredients:['baby spinach','milk','onion'],description:'A flexible weeknight soup for greens that want using.',steps:['Soften any onion or garlic in a saucepan.','Add greens and a little water, then cook until tender.','Blend with milk or yogurt until silky.','Season well and serve with toast.']}].map(recipe => ({...recipe,matchCount:matches(recipe.ingredients)})).sort((a,b) => b.matchCount-a.matchCount); }
function handleTelemetry(req, res, data, input) {
  if (!deviceAuthorised(req)) return send(res,401,{error:'Invalid ESP32 device key.'});
  const iot=ensureIot(data);
  const temperature=Number(input.temperature);
  const humidity=Number(input.humidity);
  const hasEnergy=Object.prototype.hasOwnProperty.call(input,'energyKwh');
  const energy=Number(input.energyKwh);
  if (!Number.isFinite(temperature) || temperature < -20 || temperature > 60) return send(res,400,{error:'Valid temperature is required.'});
  if (!Number.isFinite(humidity) || humidity < 0 || humidity > 100) return send(res,400,{error:'Valid humidity is required.'});
  if (typeof input.doorOpen !== 'boolean') return send(res,400,{error:'Valid doorOpen status is required.'});
  if (hasEnergy && (!Number.isFinite(energy) || energy < 0)) return send(res,400,{error:'Valid energyKwh is required.'});
  iot.deviceId=String(input.deviceId || iot.deviceId).slice(0,80);
  iot.temperature=+temperature.toFixed(1);
  iot.humidity=Math.round(humidity);
  iot.doorOpen=input.doorOpen;
  iot.lastSeen=new Date().toISOString();
  if (hasEnergy) {
    iot.energyKwh=+energy.toFixed(2);
    iot.energyLastSeen=iot.lastSeen;
  }
  writeData(data);
  return send(res,200,{success:true,serverTime:iot.lastSeen});
}
function handleCamera(req, res, data, input) {
  if (!deviceAuthorised(req)) return send(res,401,{error:'Invalid ESP32 device key.'});
  const image=String(input.imageBase64 || '').replace(/^data:image\/jpeg;base64,/, '');
  if (!image || image.length > 400000) return send(res,400,{error:'A JPEG base64 frame is required.'});
  const buffer=Buffer.from(image,'base64');
  if (buffer.length < 100 || buffer.length > 300000 || buffer[0]!==0xff || buffer[1]!==0xd8) return send(res,400,{error:'Camera frame must be a JPEG.'});
  fs.writeFileSync(cameraFile,buffer);
  const iot=ensureIot(data);
  iot.lastCameraAt=new Date().toISOString();
  writeData(data);
  return send(res,201,{success:true,capturedAt:iot.lastCameraAt});
}

const staticFiles = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/app.js', 'app.js'],
  ['/styles.css', 'styles.css']
]);

async function handleRequest(req, res) {
  let pathname;
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, { error: 'Invalid request URL.' });
  }

  try {
    if (req.method === 'GET' && pathname === '/api/iot/camera/latest.jpg') {
      if (!fs.existsSync(cameraFile)) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
      return fs.createReadStream(cameraFile).pipe(res);
    }

    if (pathname.startsWith('/api/')) {
      const data = readData();
      let match;
      if (req.method === 'GET' && pathname === '/api/dashboard') return send(res, 200, getDashboard(data));
      if (req.method === 'GET' && pathname === '/api/iot/status') return send(res, 200, getDashboard(data).iot);
      if (req.method === 'POST' && pathname === '/api/iot/telemetry') return handleTelemetry(req, res, data, await parseBody(req));
      if (req.method === 'POST' && pathname === '/api/iot/camera') return handleCamera(req, res, data, await parseBody(req));
      if (req.method === 'GET' && pathname === '/api/items') return send(res, 200, data.items.map(enrich).sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry));
      if (req.method === 'GET' && pathname === '/api/recipes') return send(res, 200, getRecipes(data.items));
      if (req.method === 'GET' && pathname === '/api/shopping-list') return send(res, 200, data.shopping);

      if (req.method === 'POST' && pathname === '/api/items') {
        const input = await parseBody(req);
        if (!validItem(input)) return send(res, 400, { error: 'Please complete all item fields.' });
        const value = input.value === undefined ? 0 : Number(input.value);
        if (!Number.isFinite(value) || value < 0) return send(res, 400, { error: 'Item value must be a non-negative number.' });
        const item = {
          id: randomUUID(),
          name: input.name.trim(),
          quantity: input.quantity.trim(),
          category: input.category.trim(),
          location: input.location.trim(),
          expiryDate: input.expiryDate,
          value,
          createdAt: new Date().toISOString()
        };
        data.items.push(item);
        writeData(data);
        return send(res, 201, enrich(item));
      }

      if ((match = pathname.match(/^\/api\/items\/([\w-]+)$/))) {
        const index = data.items.findIndex(item => item.id === match[1]);
        if (index < 0) return send(res, 404, { error: 'Item not found.' });
        if (req.method === 'DELETE') {
          data.items.splice(index, 1);
          writeData(data);
          res.writeHead(204);
          return res.end();
        }
        if (req.method === 'PATCH') {
          const input = await parseBody(req);
          const item = { ...data.items[index] };
          for (const key of ['name', 'quantity', 'category', 'location', 'expiryDate']) {
            if (Object.prototype.hasOwnProperty.call(input, key)) item[key] = input[key];
          }
          if (Object.prototype.hasOwnProperty.call(input, 'value')) item.value = Number(input.value);
          if (!validItem(item)) return send(res, 400, { error: 'Please complete all item fields.' });
          if (!Number.isFinite(Number(item.value)) || Number(item.value) < 0) {
            return send(res, 400, { error: 'Item value must be a non-negative number.' });
          }
          item.value = Number(item.value);
          data.items[index] = item;
          writeData(data);
          return send(res, 200, enrich(item));
        }
      }

      if ((match = pathname.match(/^\/api\/items\/([\w-]+)\/consume$/)) && req.method === 'POST') {
        const index = data.items.findIndex(item => item.id === match[1]);
        if (index < 0) return send(res, 404, { error: 'Item not found.' });
        const [item] = data.items.splice(index, 1);
        data.impact.foodSavedKg = +(data.impact.foodSavedKg + 0.28).toFixed(2);
        data.impact.co2Kg = +(data.impact.co2Kg + 0.67).toFixed(2);
        data.impact.valueSaved = Math.round(data.impact.valueSaved + Number(item.value || 0));
        writeData(data);
        return send(res, 200, { success: true });
      }

      if (req.method === 'POST' && pathname === '/api/shopping-list') {
        const input = await parseBody(req);
        if (typeof input.name !== 'string' || !input.name.trim()) return send(res, 400, { error: 'Please add an item name.' });
        const category = typeof input.category === 'string' && input.category.trim() ? input.category.trim() : 'Other';
        const item = { id: randomUUID(), name: input.name.trim(), category, checked: false };
        data.shopping.push(item);
        writeData(data);
        return send(res, 201, item);
      }

      if ((match = pathname.match(/^\/api\/shopping-list\/([\w-]+)$/))) {
        const index = data.shopping.findIndex(item => item.id === match[1]);
        if (index < 0) return send(res, 404, { error: 'Shopping item not found.' });
        if (req.method === 'DELETE') {
          data.shopping.splice(index, 1);
          writeData(data);
          res.writeHead(204);
          return res.end();
        }
        if (req.method === 'PATCH') {
          const input = await parseBody(req);
          if (typeof input.checked !== 'boolean') return send(res, 400, { error: 'A boolean checked value is required.' });
          data.shopping[index].checked = input.checked;
          writeData(data);
          return send(res, 200, data.shopping[index]);
        }
      }

      return send(res, 404, { error: 'API endpoint not found.' });
    }

    const file = staticFiles.get(pathname);
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const target = path.join(root, file);
    res.writeHead(200, { 'Content-Type': mimeTypes[path.extname(target)] || 'application/octet-stream' });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(target).pipe(res);
  } catch (error) {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (statusCode >= 500) console.error(error);
    if (res.headersSent || res.destroyed) return;
    return send(res, statusCode, { error: statusCode >= 500 ? 'Server error' : error.message });
  }
}

http.createServer(handleRequest).listen(port, () => console.log(`Frostiq is running at http://localhost:${port}`));
