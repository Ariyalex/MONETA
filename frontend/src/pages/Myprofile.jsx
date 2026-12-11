import { ArrowLeft, CalendarDays, Fingerprint, UserRound } from "lucide-react";

function Profile({ user, onCancel }) {
  const createdAt = user?.createdAt ? new Date(user.createdAt) : null;
  const initials = (user?.username || "U").slice(0, 2).toUpperCase();

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ACCOUNT / PROFILE</span>
          <h1>Profil akun</h1>
          <p>Informasi akun yang sedang digunakan untuk masuk ke MONETA.</p>
        </div>
        <button type="button" className="secondary-button" onClick={onCancel}>
          <ArrowLeft size={15} />
          Kembali
        </button>
      </div>

      <section className="dashboard-panel profile-panel">
        <div className="profile-panel-heading">
          <div className="profile-panel-avatar">{initials}</div>
          <div className="profile-panel-identity">
            <h2>{user?.username || "User"}</h2>
            <p>Akun MONETA</p>
          </div>
        </div>

        <div className="profile-details">
          <div className="profile-detail">
            <span className="profile-detail-label">
              <UserRound size={15} /> Username
            </span>
            <strong>{user?.username || "—"}</strong>
          </div>

          <div className="profile-detail">
            <span className="profile-detail-label">
              <Fingerprint size={15} /> Account ID
            </span>
            <strong className="profile-mono">{user?.id || "—"}</strong>
          </div>

          <div className="profile-detail">
            <span className="profile-detail-label">
              <CalendarDays size={15} /> Dibuat
            </span>
            <strong>
              {createdAt && !Number.isNaN(createdAt.getTime())
                ? createdAt.toLocaleDateString("id-ID", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })
                : "—"}
            </strong>
          </div>
        </div>

        <p className="profile-readonly-note">
          Pengubahan informasi profil belum tersedia di API backend.
        </p>
      </section>
    </div>
  );
}

export default Profile;
