const AES_KEY_TEXT = "AMINHAKEYTEM32NYTES1234567891234";
const AES_IV_TEXT = "7061737323313233";

let cachedKeyPromise = null;

async function getAesKey() {
  if (!cachedKeyPromise) {
    const keyBytes = new TextEncoder().encode(AES_KEY_TEXT);
    cachedKeyPromise = crypto.subtle.importKey(
      "raw",
      keyBytes,
      { name: "AES-CBC" },
      false,
      ["encrypt"]
    );
  }
  return cachedKeyPromise;
}

/**
 * Encrypts registration payload using AES-256-CBC (PKCS#7 padding) + Base64,
 * matching MyDTU's RegistrationProcessing.aspx/AddClassProcessing format.
 * @param {string} plainText - "classRegCode,year,semester,studentId,curriculumId,captcha"
 * @returns {Promise<string>} Base64-encoded ciphertext
 */
export async function encryptRegistrationPara(plainText) {
  const key = await getAesKey();
  const iv = new TextEncoder().encode(AES_IV_TEXT);
  const data = new TextEncoder().encode(plainText);

  const cipherBuffer = await crypto.subtle.encrypt(
    { name: "AES-CBC", iv },
    key,
    data
  );

  const bytes = new Uint8Array(cipherBuffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
