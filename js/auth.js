// auth.js — Microsoft のサインイン（MSAL Browser。前回の接続テストで4台とも確かめた方式）
// サインインの有効期限は24時間。切れていたら、毎日最初に開いたときに自動で一度だけ Microsoft の画面に切り替えて戻る（入力なし）。

const SCOPES = ['Files.ReadWrite.AppFolder'];
// アプリ登録「業務アプリ」のID（秘密情報ではない。ブラウザで動くアプリでは誰でも見られる前提の値）
const CLIENT_ID = 'a32b5c92-2073-4ea3-b7ed-23a3fb5c10b9';
const REDIRECT_KEY = 'g7.redirectAt';

let pca = null;
let account = null;
export let lastError = null;

export class NeedSignIn extends Error {}

export async function init() {
  if (!window.msal) throw new Error('サインインの部品が読み込めませんでした');
  pca = new msal.PublicClientApplication({
    auth: {
      clientId: CLIENT_ID,
      authority: 'https://login.microsoftonline.com/consumers',
      redirectUri: new URL('redirect.html', location.href).href,
    },
    cache: { cacheLocation: 'localStorage' },
  });
  await pca.initialize();
  try {
    const r = await pca.handleRedirectPromise();
    if (r?.account) account = r.account;
  } catch (e) {
    lastError = e;
  }
  if (!account) account = pca.getActiveAccount() || pca.getAllAccounts()[0] || null;
  if (account) pca.setActiveAccount(account);
}

export const hasAccount = () => !!account;

export async function token() {
  if (!pca || !account) throw new NeedSignIn('まだサインインしていません');
  try {
    return (await pca.acquireTokenSilent({ scopes: SCOPES, account })).accessToken;
  } catch (e) {
    if (e instanceof msal.InteractionRequiredAuthError) throw new NeedSignIn('サインインの有効期限が切れました');
    throw e;
  }
}

// 自動の切り替えは、10分以内に一度試していたらしない（行ったり来たりを防ぐ）
export const canAutoRedirect = () => Date.now() - Number(sessionStorage.getItem(REDIRECT_KEY) || 0) > 10 * 60 * 1000;

export async function signIn() {
  sessionStorage.setItem(REDIRECT_KEY, String(Date.now()));
  if (account) await pca.acquireTokenRedirect({ scopes: SCOPES, account });
  else await pca.loginRedirect({ scopes: SCOPES });
}

export function explain(e) {
  const code = (e && (e.errorCode || e.code)) || '';
  const text = String((e && (e.errorMessage || e.message)) || '');
  if (code === 'user_cancelled') return 'サインインが途中でキャンセルされました。';
  if (code === 'no_network_connectivity' || code === 'endpoints_resolution_error') return 'Microsoftのサインイン画面に接続できませんでした。';
  if (text.includes('AADSTS50011')) return '戻り先のURLがアプリ登録と一致していません（AADSTS50011）。アプリ登録の「リダイレクトURI」に、このページの redirect.html を足す必要があります。';
  if (text.includes('AADSTS65001')) return 'OneDriveへのアクセス許可（同意）がまだです。もう一度サインインして「はい」を選んでください。';
  return text ? `サインインでエラーが出ました（${code || text.slice(0, 80)}）` : '';
}
