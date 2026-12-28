// Supabase Edge Function: sqp-face-login
// Verifies matched user_id against public.sqp_staff_roles (face_enabled = true)
// and generates a short-lived magiclink token_hash for client verifyOtp().
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user_id } = await req.json();
    if (!user_id || typeof user_id !== 'string') {
      return new Response(JSON.stringify({ error: 'user_id is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: staffRole, error: roleError } = await supabaseAdmin
      .from('sqp_staff_roles')
      .select('user_id, face_enabled')
      .eq('user_id', user_id)
      .eq('face_enabled', true)
      .maybeSingle();

    if (roleError || !staffRole) {
      return new Response(JSON.stringify({ error: 'Face login not enabled for user' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: userRes, error: userErr } = await supabaseAdmin.auth.admin.getUserById(user_id);
    if (userErr || !userRes?.user?.email) {
      return new Response(JSON.stringify({ error: 'Auth user email not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'magiclink',
      email: userRes.user.email,
    });

    if (linkError || !linkData?.properties?.hashed_token) {
      return new Response(JSON.stringify({ error: linkError?.message ?? 'Failed to generate token' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({ token_hash: linkData.properties.hashed_token }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
