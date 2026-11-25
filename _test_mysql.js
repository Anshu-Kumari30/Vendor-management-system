const mysql = require('mysql2');
const c = mysql.createConnection({ host: '127.0.0.1', port: 3306, user: 'root', password: 'Root@3009' });
c.connect((e) => { if (e) { console.log('ERR', e.message); process.exit(1); } });
c.query('SELECT VERSION() AS v', (e, r) => { if (e) console.log('QERR', e.message); else console.log('MySQL OK', JSON.stringify(r)); c.end(); });
