const { default: makeWASocket, DisconnectReason, delay, BufferJSON, initAuthCreds, proto } = require("@whiskeysockets/baileys");
const { Client } = require('pg');
const QRCode = require('qrcode');
const express = require('express');
const pino = require('pino');

const app = express();
const port = process.env.PORT || 10000;
const SESSION_ID = 'sessao_principal'; // ID para identificar seus dados no banco

let qrCodeBase64 = null;
let sock = null;

// --- CONFIGURAÇÃO DO POSTGRES ---
const pgClient = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

// --- CUSTOM AUTH PROVIDER PARA POSTGRES ---
const usePostgresAuthState = async (client, sessionId) => {
    const writeData = async (data, id) => {
        const json = JSON.stringify(data, BufferJSON.replacer);
        await client.query(
            'INSERT INTO zap_sessions (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2',
            [`${sessionId}-${id}`, json]
        );
    };

    const readData = async (id) => {
        try {
            const res = await client.query('SELECT data FROM zap_sessions WHERE id = $1', [`${sessionId}-${id}`]);
            if (res.rows.length > 0) {
                return JSON.parse(res.rows[0].data, BufferJSON.reviver);
            }
        } catch (e) {
            return null;
        }
    };

    const removeData = async (id) => {
        await client.query('DELETE FROM zap_sessions WHERE id = $1', [`${sessionId}-${id}`]);
    };

    // Carrega as credenciais iniciais
    const creds = await readData('creds') || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(
                        ids.map(async (id) => {
                            let value = await readData(`${type}-${id}`);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            data[id] = value;
                        })
                    );
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const name = `${category}-${id}`;
                            tasks.push(value ? writeData(value, name) : removeData(name));
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: () => writeData(creds, 'creds')
    };
};

// --- LÓGICA PRINCIPAL DO WHATSAPP ---
async function startWhatsApp() {
    await pgClient.connect();
    console.log("🐘 Conectado ao Postgres (Neon)");

    const { state, saveCreds } = await usePostgresAuthState(pgClient, SESSION_ID);

    sock = makeWASocket({
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['Sniper Market', 'Chrome', '1.0.0']
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            qrCodeBase64 = await QRCode.toDataURL(qr);
            console.log("📉 Novo QR Code pronto para ser escaneado.");
        }

        if (connection === 'close') {
            const shouldReconnect = lastDisconnect.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('🔄 Conexão encerrada. Reconectando:', shouldReconnect);
            if (shouldReconnect) startWhatsApp();
        } else if (connection === 'open') {
            qrCodeBase64 = null;
            console.log('✅ SNIPER CONECTADO E PERSISTIDO NO BANCO!');
        }
    });
}

// --- ROTAS EXPRESS ---
app.get('/', (req, res) => {
    if (qrCodeBase64) {
        res.send(`<html><body style="background:#0f172a;color:white;text-align:center;padding-top:50px;font-family:sans-serif;">
            <h1>Escanear Conexão</h1>
            <div style="background:white;padding:15px;display:inline-block;border-radius:10px;">
                <img src="${qrCodeBase64}" />
            </div>
            <p>O QR Code será salvo no Neon após o scan.</p>
            <script>setTimeout(()=>location.reload(), 15000)</script>
        </body></html>`);
    } else {
        res.send("<h1>Conectado ou Gerando código...</h1><script>setTimeout(()=>location.reload(), 5000)</script>");
    }
});

// Exemplo de rota de disparo
app.get('/send', async (req, res) => {
    const { num, msg, delay } = req.query;
    if (!sock || !num || !msg) return res.send("Parâmetros ausentes.");
    
    try {
        const jid = `${num}@s.whatsapp.net`;
        
        // Simula o "Digitando..." se houver delay informado
        if (delay) {
            await sock.sendPresenceUpdate('composing', jid);
            await sleep(parseInt(delay));
            await sock.sendPresenceUpdate('paused', jid);
        }

        await sock.sendMessage(jid, { text: msg });
        res.send(`Sucesso: ${num}`);
    } catch (err) {
        res.status(500).send(`Erro: ${err.message}`);
    }
});

app.listen(port, () => {
    console.log(`Server ON: ${port}`);
    startWhatsApp();
});