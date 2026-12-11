import { useState } from "react";
import { ArrowLeft, Network, Save } from "lucide-react";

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

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.name.trim() || !form.address.trim()) {
      alert("Nama target dan alamat wajib diisi.");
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
      throw error;
    }
  };

  return (
    <div className="form-page">
      <button className="back-button" onClick={onCancel}>
        <ArrowLeft size={17} /> Back
      </button>

      <div className="form-page-heading">
        <div className="form-icon">
          <Network size={23} />
        </div>
        <div>
          <span className="page-eyebrow">NETWORK MANAGEMENT</span>
          <h1>Add Network Target</h1>
          <p>Daftarkan endpoint yang dapat dijangkau oleh monitoring backend.</p>
        </div>
      </div>

      <form className="data-form" onSubmit={handleSubmit}>
        <div className="form-section">
          <h3>Target Information</h3>
          <p>Alamat harus sesuai dengan jenis probe dan dapat dijangkau dari backend.</p>

          <div className="form-grid">
            <label className="form-field">
              Target Name *
              <input name="name" value={form.name} onChange={handleChange} placeholder="e.g. Main Production Server" required />
            </label>

            <label className="form-field">
              Address *
              <input name="address" value={form.address} onChange={handleChange} placeholder="hostname / IP; HTTP(S) URL; atau host:port untuk TCP" required />
            </label>

            <label className="form-field">
              Probe Type *
              <select name="probeType" value={form.probeType} onChange={handleChange}>
                <option value="ICMP">ICMP</option>
                <option value="HTTP">HTTP</option>
                <option value="HTTPS">HTTPS</option>
                <option value="TCP">TCP</option>
              </select>
            </label>

            <label className="form-field">
              Interval (seconds)
              <input type="number" name="intervalSeconds" min="15" max="300" value={form.intervalSeconds} onChange={handleChange} required />
            </label>

            <label className="form-field">
              Timeout (seconds)
              <input type="number" name="timeoutSeconds" min="1" max="10" value={form.timeoutSeconds} onChange={handleChange} required />
            </label>

            <label className="form-field full-width">
              Description
              <textarea name="description" value={form.description} onChange={handleChange} placeholder="Describe this network target..." rows="4" />
            </label>
          </div>
        </div>

        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            <Save size={17} /> {saving ? "Saving..." : "Save Target"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default AddTarget;
