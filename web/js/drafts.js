let database;

function open() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('wugui-device-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('草稿存储正被其他页面使用。'));
  }).catch((error) => { database = undefined; throw error; });
  return database;
}

async function access(key, method, value) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('drafts', method === 'get' ? 'readonly' : 'readwrite');
    const store = transaction.objectStore('drafts');
    const request = method === 'put' ? store.put(value, key) : store[method](key);
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

export const drafts = {
  get: (key) => access(key, 'get'),
  put: (key, value) => access(key, 'put', value),
  remove: (key) => Promise.all([access(key, 'delete'), access(key + ':images', 'delete')]),
};
