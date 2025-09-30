import { NextResponse } from 'next/server';
import admin from '@/lib/firebase-admin';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tgUserId = searchParams.get('tg_user_id');

  if (!tgUserId) {
    return NextResponse.json({ error: 'Telegram user ID is required' }, { status: 400 });
  }

  try {
    // 👇 uid будет tg_<id>, чтобы избежать пересечений с обычными Firebase юзерами
    const uid = `tg_${tgUserId}`;

    const customToken = await admin.auth().createCustomToken(uid, {
      provider: "telegram",
      tg_user_id: tgUserId,
    });

    return NextResponse.json({ token: customToken });
  } catch (error) {
    console.error('Error creating custom token:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
