# แพลตฟอร์มซีรีย์สั้น

เว็บดูซีรีย์แนวตั้งตอนละ 1-2 นาที เลือกภาษาเสียงและคำบรรยายได้ พร้อมหน้าทีมงาน ทำงานบน Cloudflare Workers, D1, R2 และ Zero Trust Access

## เปิดในเครื่อง

ต้องมี Node 22 ขึ้นไป และ ffmpeg

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run dev          # http://localhost:8787 และ /admin
npm run seed         # อีกหน้าต่าง ใส่ซีรีย์ตัวอย่าง ใช้กับเครื่องตัวเองเท่านั้น
```

`DEV_ADMIN_EMAIL` ใน `.dev.vars` เปิดหน้าทีมงานโดยไม่ต้องล็อกอิน และมีผลเฉพาะที่ localhost อย่าตั้งค่านี้บนระบบจริง

### บน Windows

ไม่ต้องมีบัญชี Cloudflare ไม่ต้องมีโดเมน ทุกอย่างอยู่ในเครื่องนี้

1. ติดตั้งครั้งเดียว ใน PowerShell: `winget install OpenJS.NodeJS.LTS` และ `winget install Gyan.FFmpeg` แล้วเปิดหน้าต่างใหม่
2. ดับเบิลคลิก `start-windows.cmd` ครั้งแรกจะติดตั้งส่วนประกอบเอง และถามยืนยันสร้างฐานข้อมูลในเครื่อง (Y/n) ให้กด Enter เมื่อพร้อมแล้วเบราว์เซอร์จะเปิด http://localhost:8787 ให้เอง
3. หน้าทีมงานอยู่ที่ http://localhost:8787/admin
4. อยากได้ซีรีย์ตัวอย่าง ให้เปิดอีกหน้าต่างในโฟลเดอร์นี้แล้วสั่ง `node seed/seed.mjs` ครั้งเดียว

**ดูบนมือถือ:** ตั้ง Wi-Fi บ้านเป็น Private ก่อน (Settings > Network & internet > Wi-Fi > ชื่อ Wi-Fi) ปิดหน้าต่างเดิม แล้วดับเบิลคลิก `start-windows-phone.cmd` ถ้า Windows ถามเรื่องไฟร์วอลล์ของ Node.js ให้อนุญาตเฉพาะเครือข่ายส่วนตัว (Private) เบราว์เซอร์จะเปิดที่อยู่แบบ `http://192.168.x.x:8787` ให้พิมพ์ที่อยู่นั้นในมือถือที่ต่อ Wi-Fi เดียวกัน ทุกคนใน Wi-Fi นั้นเปิดดูได้ แต่หน้าทีมงานจะปิดในโหมดนี้ ใช้กับ Wi-Fi บ้านเท่านั้น

ปิดหน้าต่างเพื่อหยุด รับโค้ดรุ่นใหม่ด้วย `git pull` ในโฟลเดอร์นี้ ซีรีย์ที่เพิ่มไว้อยู่ใน `.wrangler\state` อย่าลบ และคัดลอกโฟลเดอร์นี้เก็บไว้เป็นไฟล์สำรองตอนปิดระบบแล้ว (`npm run backup` เก็บเฉพาะฐานข้อมูล ไม่รวมวิดีโอ) คำสั่งเพิ่มตอนด้านล่างให้พิมพ์บรรทัดเดียว และใช้ `node tools/prepare.mjs` แทน `npm run prepare-episode --`

## เพิ่มตอนใหม่

1. สร้างซีรีย์และใส่ภาพปกใน `/admin`
2. แปลงและอัปโหลดบนเครื่องทีมงาน

   ```sh
   npm run prepare-episode -- --series ลิงก์เรื่อง --episode 1 --video ep1.mp4 \
     --audio en=ep1-en.wav --audio th=ep1-th.wav --subs th=ep1-th.srt \
     --ai-tool "Wan 2.2 5B" --tool HeyGen
   ```

   เพิ่มภาษาภายหลังได้ด้วยคำสั่งเดียวกันโดยไม่ใส่ `--video` ระบบจริงต้องตั้ง `SITE_URL`, `CF_ACCESS_CLIENT_ID` และ `CF_ACCESS_CLIENT_SECRET`
3. ใน `/admin` กดดูตัวอย่าง กดผ่านการตรวจทีละภาษา แล้วเผยแพร่ตอนและเรื่อง

ไฟล์ที่ยังไม่เผยแพร่อยู่ใน bucket `short-series-draft` ซึ่งไม่มีทางเข้าสาธารณะ การเผยแพร่คัดลอกไฟล์ไป `short-series-public` และการถอนลบไฟล์ออกทันที เครื่องของผู้ชมที่เคยดูแล้วอาจยังมีไฟล์ในแคชได้ไม่เกิน 1 วัน

## ขึ้นระบบจริงครั้งแรก

ต้องมีบัญชี Cloudflare แบบ Workers Paid และโดเมน

1. `npx wrangler login`
2. `npx wrangler d1 create short-series` แล้วใส่ `database_id` ใน `wrangler.jsonc`
3. `npx wrangler r2 bucket create short-series-public` และ `short-series-draft` อย่าเปิด public access ให้ทั้งสอง bucket
4. ใน Zero Trust สร้าง Access application ครอบ `โดเมน/admin` และ `โดเมน/admin/*` อนุญาตเฉพาะอีเมลทีมงาน และสร้าง service token สำหรับเครื่องมืออัปโหลด
5. ใส่ `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ADMIN_EMAILS`, `ADMIN_SERVICE_TOKENS` (Client ID) และ `routes` ของโดเมนใน `wrangler.jsonc` ถ้าไม่ตั้งค่า หน้าทีมงานจะปิดทั้งหมด
6. `npx wrangler secret put ALERT_WEBHOOK` ใส่ URL รับแจ้งเตือน
7. `npm run deploy`

## ดูแลระบบ

- **เฝ้าระวัง:** ระบบตรวจตัวเองทุก 5 นาทีและส่งแจ้งเตือนไป `ALERT_WEBHOOK` ถ้าทั้งระบบล่ม ตัวตรวจนี้จะล่มด้วย จึงต้องตั้งบริการภายนอกให้เปิด `/healthz` เพิ่ม
- **สำรอง:** `npm run backup` ได้ไฟล์ SQL ใน `backups/` เก็บไฟล์ต้นฉบับวิดีโอไว้นอก R2 ด้วย
- **กู้ฐานข้อมูล:** สร้าง D1 ใหม่ แล้ว `npx wrangler d1 execute DB --remote --file ไฟล์.sql`
- **ย้อนรุ่นเว็บ:** `npx wrangler rollback`

## ทดสอบ

| คำสั่ง | ตรวจอะไร |
| --- | --- |
| `npm test` | ชนิดข้อมูล การตรวจสิทธิ์ และ 20 feature บน Chrome, Firefox, WebKit |
| `npm run test:speed` | หน้าแรกและเวลาเริ่มวิดีโอบน 4G จำลอง |
| `npm run test:load` | ผู้ชมจำลอง 200 คน |
| `npm run test:ops` | กู้ฐานข้อมูลและแจ้งเตือน |
| `npm run test:local` | เล่น สลับภาษา คำบรรยาย และเล่นต่อ ของทุกเรื่องที่เผยแพร่อยู่ ใช้บน Windows ได้ (ใช้ Edge) |

`test:speed`, `test:load` และ `test:ops` ใช้ข้อมูลจาก `npm run seed` ข้อทดสอบเสียงบน Firefox และ WebKit ใช้ PulseAudio ชุดทดสอบเบราว์เซอร์และ `test:ops` จึงรันบน Linux

## สื่อตัวอย่าง

ไฟล์ใน `seed/media` เป็นภาพวาดด้วยโค้ดและเสียงสังเคราะห์จาก espeak-ng ใช้ทดสอบเท่านั้น วิธีสร้างอยู่ใน `tools/art`
