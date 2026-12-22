import { ArrowLeft, CalendarBlank, Fingerprint, User } from "@phosphor-icons/react";

function Profile({ user, onCancel }) {
  const createdAt = user?.createdAt ? new Date(user.createdAt) : null;
  const initials = (user?.username || "U").slice(0, 2).toUpperCase();

  return (
    <div className="page-container">
      <div className="page-heading">
        <div>
          <h1>Profil Akun</h1>
          <p>Informasi akun administrator yang aktif di sesi saat ini.</p>
        </div>
        <button type="button" className="secondary-button" onClick={onCancel}>
          <ArrowLeft size={15} weight="regular" />
          Kembali
        </button>
      </div>

      <section className="panel-surface profile-panel">
        <div className="profile-panel-heading">
          <div className="profile-panel-avatar">{initials}</div>
          <div>
            <h2>{user?.username || "Admin"}</h2>
            <p>Administrator MONETA</p>
          </div>
        </div>

        <div className="profile-details">
          <div className="profile-detail">
            <span>
              <User size={15} weight="regular" /> Username
            </span>
            <strong>{user?.username || "—"}</strong>
          </div>

          <div className="profile-detail">
            <span>
              <Fingerprint size={15} weight="regular" /> ID Akun
            </span>
            <strong className="mono-val">{user?.id || "—"}</strong>
          </div>

          <div className="profile-detail">
            <span>
              <CalendarBlank size={15} weight="regular" /> Dibuat Pada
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
          Pengubahan kata sandi dan informasi profil dilakukan melalui konfigurasi akun backend.
        </p>
      </section>
    </div>
  );
}

export default Profile;
