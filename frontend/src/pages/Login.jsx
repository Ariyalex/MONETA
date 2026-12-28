import { useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeSlash,
  LockKey,
  Pulse,
  ShieldCheck,
  User,
} from "@phosphor-icons/react";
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
        <section
          className="auth-showcase"
          aria-label="Ringkasan platform MONETA"
        >
          <a className="auth-logo" href="/" aria-label="MONETA">
            <span className="auth-logo-mark">
              <Pulse size={18} weight="bold" />
            </span>
            <span>MONETA</span>
          </a>

          <div className="auth-showcase-copy">
            <h1>Pemantauan jaringan dan deteksi anomali dalam satu konsol.</h1>
            <p>
              Pantau latensi probe HTTP, ICMP, dan TCP dari Prometheus serta
              tinjau indikasi gangguan jaringan secara terstruktur.
            </p>
          </div>

          <div className="auth-showcase-footer">
            <ShieldCheck size={16} weight="regular" />
            <span>
              Autentikasi sesi terlindungi melalui cookie HttpOnly backend
            </span>
          </div>
        </section>

        <section className="auth-panel">
          <div className="auth-form-wrap">
            <div className="auth-mobile-brand">
              <span className="auth-logo-mark">
                <Pulse size={18} weight="bold" />
              </span>
              <span>MONETA</span>
            </div>

            <h2>Masuk ke MONETA</h2>
            <p className="auth-form-description">
              Gunakan akun administrator untuk mengakses dashboard monitoring.
            </p>

            <form className="auth-form" onSubmit={handleSubmit}>
              {error && (
                <div className="auth-error" role="alert" aria-live="polite">
                  <span>{error}</span>
                </div>
              )}

              <label className="auth-field" htmlFor="login-username">
                <span className="auth-label-text">Username</span>
                <span className="auth-input-wrap">
                  <User size={17} weight="regular" aria-hidden="true" />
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
                  <LockKey size={17} weight="regular" aria-hidden="true" />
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
                    aria-label={
                      showPassword
                        ? "Sembunyikan password"
                        : "Tampilkan password"
                    }
                    aria-pressed={showPassword}
                    disabled={loading}
                  >
                    {showPassword ? <EyeSlash size={16} /> : <Eye size={16} />}
                  </button>
                </span>
              </label>

              <button className="auth-submit" type="submit" disabled={loading}>
                <span>{loading ? "Memverifikasi..." : "Masuk"}</span>
                {loading ? (
                  <span className="auth-spinner" aria-hidden="true" />
                ) : (
                  <ArrowRight size={16} weight="bold" />
                )}
              </button>
            </form>

            <div className="auth-form-description">
              <h3>Akun Percobaan</h3>
              <p>
                Username: admin
                <br />
                Password: admin123456789
              </p>
            </div>
          </div>

          <footer className="auth-panel-footer">
            MONETA · Network Monitoring &amp; Anomaly Detection
          </footer>
        </section>
      </div>
    </main>
  );
}

export default Login;
