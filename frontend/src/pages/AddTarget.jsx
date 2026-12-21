import { useState } from "react";
import { ArrowLeft, FloppyDisk, HardDrives } from "@phosphor-icons/react";

function AddTarget({ onCancel, onSubmit }) {
  const [form, setForm] = useState({
    name: "",
    address: "",
    probeType: "ICMP",
    intervalSeconds: 30,
    timeoutSeconds: 5,
    description: "",
  });
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState("");

  const handleChange = (event) => {
    setForm({ ...form, [event.target.name]: event.target.value });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setValidationError("");

    if (!form.name.trim() || !form.address.trim()) {
      setValidationError("Nama target dan alamat endpoint wajib diisi.");
      return;
    }

    setSaving(true);
    try {
      const saved = await onSubmit({
        ...form,
        name: form.name.trim(),
        address: form.address.trim(),
      });
      if (!saved) setSaving(false);
    } catch (error) {
      setSaving(false);
      setValidationError(error?.message || "Gagal menyimpan target.");
    }
  };

  return (
    <div className="form-page">
      <button type="button" className="secondary-button back-button" onClick={onCancel}>
        <ArrowLeft size={16} weight="regular" /> Kembali
      </button>

      <div className="form-page-heading">
        <div className="form-icon">
          <HardDrives size={22} weight="regular" />
        </div>
        <div>
          <h1>Tambah Network Target</h1>
          <p>Daftarkan endpoint jaringan baru agar dipantau oleh Blackbox Exporter dan Prometheus.</p>
        </div>
      </div>

      <form className="panel-surface data-form" onSubmit={handleSubmit}>
        <div className="form-section">
          <h3>Konfigurasi Endpoint</h3>
          <p>Sesuaikan alamat dengan jenis probe yang dipilih.</p>

          {validationError && (
            <div className="inline-error" role="alert">
              {validationError}
            </div>
          )}

          <div className="form-grid">
            <label className="form-field">
              Nama Target
              <input
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="Contoh: Server Portal Akademik"
                required
              />
            </label>

            <label className="form-field">
              Alamat / URL / Host:Port
              <input
                name="address"
                value={form.address}
                onChange={handleChange}
                placeholder="https://example.org/ atau 10.0.0.1 atau host:443"
                required
              />
            </label>

            <label className="form-field">
              Protokol Probe
              <select name="probeType" value={form.probeType} onChange={handleChange}>
                <option value="ICMP">ICMP</option>
                <option value="HTTP">HTTP</option>
                <option value="HTTPS">HTTPS</option>
                <option value="TCP">TCP</option>
              </select>
            </label>

            <label className="form-field">
              Interval Scrape (detik)
              <input
                type="number"
                name="intervalSeconds"
                min="15"
                max="300"
                value={form.intervalSeconds}
                onChange={handleChange}
                required
              />
            </label>

            <label className="form-field">
              Timeout Probe (detik)
              <input
                type="number"
                name="timeoutSeconds"
                min="1"
                max="10"
                value={form.timeoutSeconds}
                onChange={handleChange}
                required
              />
            </label>

            <label className="form-field full-width">
              Keterangan
              <textarea
                name="description"
                value={form.description}
                onChange={handleChange}
                placeholder="Catatan singkat mengenai layanan atau lokasi perangkat..."
                rows="3"
              />
            </label>
          </div>
        </div>

        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onCancel}>
            Batal
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            <FloppyDisk size={16} weight="regular" /> {saving ? "Menyimpan..." : "Simpan Target"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default AddTarget;
