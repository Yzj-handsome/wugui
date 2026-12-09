const { createHash, createHmac } = require('node:crypto');
const hash = data => createHash('sha256').update(data).digest('hex');
const mac = (key, text) => createHmac('sha256', key).update(text).digest();
const envId = 'qinghe-env-d0gzjtmlc3ed3d7bc';

// TC3 sign a fixed CloudBase operation using only the function execution role.
async function sql(statement) {
  const { TENCENTCLOUD_SECRETID: id, TENCENTCLOUD_SECRETKEY: key, TENCENTCLOUD_SESSIONTOKEN: token } = process.env;
  if (!id || !key || !token) throw Error('FunctionCredentialsUnavailable');
  const host = 'tcb.tencentcloudapi.com';
  const timestamp = Math.floor(Date.now() / 1000);
  const day = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const scope = day + '/tcb/tc3_request';
  const payload = JSON.stringify({ EnvId: envId, Sql: statement });
  const signed = 'content-type;host';
  const canonical = ['POST', '/', '', 'content-type:application/json\nhost:' + host + '\n', signed, hash(payload)].join('\n');
  const signingKey = mac(mac(mac('TC3' + key, day), 'tcb'), 'tc3_request');
  const signature = mac(signingKey, ['TC3-HMAC-SHA256', timestamp, scope, hash(canonical)].join('\n')).toString('hex');
  const response = await fetch('https://' + host, {
    method: 'POST', body: payload, signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', 'X-TC-Action': 'ExecutePGSql', 'X-TC-Version': '2018-06-08',
      'X-TC-Timestamp': String(timestamp), 'X-TC-Region': 'ap-shanghai', 'X-TC-Token': token,
      Authorization: 'TC3-HMAC-SHA256 Credential=' + id + '/' + scope + ', SignedHeaders=' + signed + ', Signature=' + signature },
  });
  const { Response: result } = await response.json();
  if (!result || result.Error) throw Error(result?.Error?.Code || 'DatabaseUnavailable');
  return (result.Rows || []).map(row => JSON.parse(row));
}

// User values only appear as base64-encoded JSON literals, never as SQL syntax.
function argument(value) {
  return "convert_from(decode('" + Buffer.from(JSON.stringify(value)).toString('base64') + "','base64'),'UTF8')::jsonb";
}
module.exports = { sql, argument };
