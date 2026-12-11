import { useState } from "react";
import {
  Activity,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import "./Login.css";

function Login({ onLogin, error, loading }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = (event) => {
    event.preventDefault();
    onLogin({ username: username.trim(), password });
  };

  return (
    <main className="auth-page">
      <div className="auth-shell">
        <section className="auth-showcase" aria-label="Tentang MONETA">
          <a className="auth-logo" href="/" aria-label="MONETA beranda">
            <span className="auth-logo-mark"><Activity size={21} /></span>
            <span>MONETA</span>
          </a>

          <div className="auth-showcase-copy">
            <span className="auth-kicker"><span /> NETWORK OPERATIONS</span>
            <h1>Jaringan terpantau.<br /><span>Gangguan terdeteksi.</span></h1>
            <p>
              Satu ruang kerja untuk memantau target, memahami anomali, dan
              menangani insiden jaringan.
            </p>
          </div>

          <div className="auth-showcase-footer">
            <ShieldCheck size={16} />
            <span>Akses terlindungi dengan autentikasi MONETA</span>
          </div>
          <div className="auth-orbit auth-orbit-one" />
          <div className="auth-orbit auth-orbit-two" />
          <div className="auth-orbit auth-orbit-three" />
        </section>

        <section className="auth-panel">
          <div className="auth-form-wrap">
            <div className="auth-mobile-brand">
              <span className="auth-logo-mark"><Activity size={21} /></span>
              <span>MONETA</span>
            </div>

            <span className="auth-form-kicker">SELAMAT DATANG KEMBALI</span>
            <h2>Masuk ke akun Anda</h2>
            <p className="auth-form-description">
              Masukkan kredensial untuk melanjutkan ke dashboard monitoring.
            </p>

            <form className="auth-form" onSubmit={handleSubmit}>
              {error && (
                <div className="auth-error" role="alert" aria-live="polite">
                  <span className="auth-error-mark">!</span>
                  <span>{error}</span>
                </div>
              )}

              <label className="auth-field" htmlFor="login-username">
                <span className="auth-label-text">Username</span>
                <span className="auth-input-wrap">
                  <UserRound size={18} aria-hidden="true" />
                  <input
                    id="login-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck="false"
                    placeholder="Masukkan username"
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    required
                    disabled={loading}
                  />
                </span>
              </label>

              <label className="auth-field" htmlFor="login-password">
                <span className="auth-label-text">Password</span>
                <span className="auth-input-wrap">
                  <LockKeyhole size={18} aria-hidden="true" />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Masukkan password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    disabled={loading}
                  />
                  <button
                    className="auth-password-toggle"
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                    aria-pressed={showPassword}
                    disabled={loading}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </label>

              <button className="auth-submit" type="submit" disabled={loading}>
                <span>{loading ? "Sedang masuk..." : "Masuk ke MONETA"}</span>
                {loading ? <span className="auth-spinner" aria-hidden="true" /> : <ArrowRight size={18} />}
              </button>
              <p className="auth-secure-note">
                <ShieldCheck size={14} />
                Sesi Anda diamankan melalui koneksi backend.
              </p>
            </form>
          </div>

          <footer className="auth-panel-footer">
            MONETA <span>·</span> NETWORK INTELLIGENCE
          </footer>
        </section>
      </div>
    </main>
  );
}

export default Login;
