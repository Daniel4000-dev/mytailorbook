import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getRequestIp } from '@/lib/rateLimit';

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const admin = createAdminClient();
    const nowIso = new Date().toISOString();

    // 1. Update user's last_active_at and retrieve their shop_id
    const { data: profile } = await admin
      .from('profiles')
      .update({ last_active_at: nowIso })
      .eq('id', user.id)
      .select('shop_id')
      .maybeSingle();

    // 2. Record this staff device's recent IP (6h sliding window) so opening a customer
    //    tracking link from iOS PWA, Android PWA, WhatsApp in-app browser, or native
    //    App Store / Play Store WebView never triggers a false "Client Opened Live Tracker" alert.
    if (profile?.shop_id) {
      const ip = await getRequestIp();
      if (ip && ip !== 'unknown') {
        const staffIpKey = `staff_ip:${profile.shop_id}:${ip}`;
        await admin.from('rate_limit_hits').delete().eq('key', staffIpKey);
        await admin.from('rate_limit_hits').insert({ key: staffIpKey });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Heartbeat error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
