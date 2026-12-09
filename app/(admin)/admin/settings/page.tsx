import { createClient } from "@/lib/supabase/server";
import { SettingsIcon } from "lucide-react";
import { SettingsClient } from "./SettingsClient";

export const metadata = {
  title: "Settings | Admin | VOUXA",
};

export default async function AdminSettingsPage() {
  const supabase = await createClient();

  const { data: settings } = await supabase
    .from("vouxa_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  const homepageCfg = (settings?.homepage_config as any) || {};
  const defaultWarning =
    "If video isn't playing or buffering, try switching to another server. Try waiting on a server if it's loading, some take a bit of time. Some servers may contain a few ads.";

  const initialSettings = {
    maintenance_mode: Boolean(settings?.maintenance_mode),
    maintenance_text:
      settings?.maintenance_text ||
      'We are currently performing maintenance. Please check back later.',
    announcement_text: settings?.announcement_text || '',
    server_warning_text: homepageCfg?.server_warning_text || defaultWarning,
  };

  return (
    <div className="admin-settings-wrap" style={{ maxWidth: '1200px', margin: '0 auto', padding: '96px 24px 80px' }}>
      <style>{`
        @media (max-width: 768px) {
          .admin-settings-wrap { padding: 80px 14px calc(48px + env(safe-area-inset-bottom)) !important; }
          .admin-settings-head { gap: 12px !important; margin-bottom: 24px !important; }
          .admin-settings-icon { padding: 12px !important; }
          .admin-settings-icon svg { width: 22px !important; height: 22px !important; }
          .admin-settings-head h1 { font-size: 24px !important; }
          .admin-settings-head p { font-size: 13.5px !important; }
        }
      `}</style>
      
      <div className="admin-settings-head" style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '36px' }}>
        <div className="admin-settings-icon" style={{ background: 'rgba(255,255,255,0.05)', padding: '16px', borderRadius: '50%', flexShrink: 0 }}>
          <SettingsIcon size={32} className="text-vtext-muted" />
        </div>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: '32px', fontWeight: 800, color: '#F2F2F0', margin: '0 0 6px 0', letterSpacing: '-0.02em' }}>
            Platform Settings
          </h1>
          <p style={{ color: '#7E7E7E', fontSize: '15px', margin: 0, fontWeight: 500 }}>
            Manage global platform visibility and announcements.
          </p>
        </div>
      </div>

      <SettingsClient initialSettings={initialSettings} />
    </div>
  );
}
