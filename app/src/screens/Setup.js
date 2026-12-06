import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { store } from '../lib/store';
import { resetDemo } from '../lib/demo';
export function Setup() {
    const [url, setUrl] = useState('');
    const [token, setToken] = useState('');
    const [user, setUser] = useState('パパ');
    const [custom, setCustom] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const userName = user === 'その他' ? custom.trim() : user;
    async function start(demo = false) {
        setError(null);
        if (!demo) {
            if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url.trim())) {
                setError('URL は https://script.google.com/… /exec の形で入力してください');
                return;
            }
            if (!token.trim()) {
                setError('合言葉を入力してください');
                return;
            }
        }
        if (!userName) {
            setError('名前を入力してください');
            return;
        }
        setBusy(true);
        try {
            if (demo)
                resetDemo();
            await store.connect(demo ? { url: 'demo', token: '', user: userName } : { url: url.trim(), token: token.trim(), user: userName });
        }
        catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        }
        finally {
            setBusy(false);
        }
    }
    return (_jsx("div", { className: "app", children: _jsxs("div", { className: "content form", style: { paddingTop: 48 }, children: [_jsx("div", { className: "center", style: { fontSize: 24, fontWeight: 'bold', color: '#ff7a33' }, children: "\u3082\u3050\u3082\u3050\u30B9\u30B1\u30B8\u30E5\u30FC\u30E9\u30FC" }), _jsx("div", { className: "center muted", style: { margin: '6px 0 28px' }, children: "\u96E2\u4E73\u98DF\u306E\u732E\u7ACB\u3065\u304F\u308A\u3092\u30B5\u30DD\u30FC\u30C8" }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "url", children: "Apps Script \u306E\u30A6\u30A7\u30D6\u30A2\u30D7\u30EA URL" }), _jsx("input", { id: "url", className: "in", value: url, onChange: (e) => setUrl(e.target.value), placeholder: "https://script.google.com/macros/s/\u2026/exec", autoCapitalize: "off", autoCorrect: "off" })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "token", children: "\u5408\u8A00\u8449" }), _jsx("input", { id: "token", className: "in", type: "password", value: token, onChange: (e) => setToken(e.target.value), autoCapitalize: "off" })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", children: "\u3042\u306A\u305F\u306E\u540D\u524D\uFF08\u66F4\u65B0\u8005\u3068\u3057\u3066\u8A18\u9332\uFF09" }), _jsx("div", { className: "radio", children: ['パパ', 'ママ', 'その他'].map((n) => (_jsx("button", { type: "button", className: user === n ? 'on' : '', onClick: () => setUser(n), children: n }, n))) }), user === 'その他' && (_jsx("input", { className: "in", style: { marginTop: 6 }, value: custom, onChange: (e) => setCustom(e.target.value), placeholder: "\u540D\u524D" }))] }), _jsxs("div", { className: "alerts", children: [error && _jsx("div", { className: "a-err", children: error }), _jsx("div", { className: "a-info", children: "URL \u3068\u5408\u8A00\u8449\u306F\u3053\u306E\u7AEF\u672B\u306B\u3060\u3051\u4FDD\u5B58\u3055\u308C\u307E\u3059" })] }), _jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-pri", disabled: busy, onClick: () => start(false), children: busy ? '接続中…' : '接続テストして始める' }) }), _jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-sec", disabled: busy, onClick: () => start(true), children: "\u30C7\u30E2\u30E2\u30FC\u30C9\u3067\u8A66\u3059\uFF08\u7AEF\u672B\u5185\u306E\u30B5\u30F3\u30D7\u30EB\u30C7\u30FC\u30BF\uFF09" }) })] }) }));
}
