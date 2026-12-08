# EDU School Directory API

API แบบอ่านอย่างเดียวสำหรับให้แอปในเครือค้นหาชื่อโรงเรียน จำนวนห้อง รายชื่อห้องเรียน จำนวนนักเรียนต่อห้อง และประเภทหุ่นยนต์ที่โรงเรียนใช้เรียน ขอบเขตข้อมูลของ API นี้ไม่รวมรายชื่อนักเรียน รายละเอียดผลสอบ หรือคะแนน

## Endpoint

```text
GET https://<project-ref>.supabase.co/functions/v1/school-directory
```

ส่งข้อมูลยืนยันตัวตนผ่าน header เท่านั้น:

```text
x-api-client: app-a
x-api-key: <secret-of-app-a>
```

ค้นหาจากชื่อโรงเรียน:

```text
GET /functions/v1/school-directory?q=ศรีบางลาง
```

เรียกรายชื่อโรงเรียนทั้งหมดแบบแบ่งหน้า (ไม่ต้องส่ง `q`):

```text
GET /functions/v1/school-directory?page=1&page_size=50
```

กรองด้วยรหัสหรือชื่อสำนักงาน:

```text
GET /functions/v1/school-directory?office_id=<office-id>&page=1&page_size=50
GET /functions/v1/school-directory?office=สำนักงานหาดใหญ่&page=1&page_size=50
```

ค้นหาจากรหัสโรงเรียน:

```text
GET /functions/v1/school-directory?school_id=<school-id>
```

พารามิเตอร์เสริม:

- `academic_year` และ `term` จำกัดปีการศึกษาและภาคเรียน
- `page` เริ่มต้นที่ `1`
- `page_size` เริ่มต้นที่ `20` และสูงสุด `50`

ตัวอย่างผลลัพธ์:

```json
{
  "data": [
    {
      "school_id": "school-123",
      "school_name": "โรงเรียน A",
      "academic_year": "2569",
      "term": "1",
      "office": {
        "office_id": "office-1",
        "office_name": "สำนักงานหาดใหญ่"
      },
      "classroom_count": 2,
      "student_count": 57,
      "robot_types": ["Code & Go", "Micro:bit"],
      "classrooms": [
        { "classroom_id": "room-1", "classroom_name": "ป.4/1", "student_count": 29 },
        { "classroom_id": "room-2", "classroom_name": "ป.4/2", "student_count": 28 }
      ]
    }
  ],
  "pagination": { "page": 1, "page_size": 20, "total": 1, "has_more": false }
}
```

`student_count` คือจำนวนนักเรียนที่ยังเรียนอยู่ (`active = true`) ของแต่ละห้อง และผลรวมทั้งโรงเรียน เป็นตัวเลขอย่างเดียว ไม่มีชื่อนักเรียน ใช้สำหรับคำนวณอุปกรณ์ที่ต้องเตรียม

หากชื่อโรงเรียนซ้ำข้ามปีหรือภาคเรียน API จะใช้รายการที่ใหม่ที่สุดเป็นค่าเริ่มต้น แอปสามารถส่ง `academic_year` และ `term` เพื่อเลือกรายการให้ชัดเจนได้

## ตั้งค่าและเผยแพร่

สร้าง secret เป็น JSON โดยให้แต่ละแอปมี key แยกกัน:

```powershell
supabase secrets set 'EDU_DIRECTORY_API_KEYS={"app-a":"<long-random-secret>"}'
```

ถ้าเรียกจากเว็บเบราว์เซอร์ ให้ระบุ origin ที่อนุญาต (คั่นด้วย comma เมื่อมีหลายเว็บ):

```powershell
supabase secrets set 'EDU_DIRECTORY_ALLOWED_ORIGINS=https://app-a.example.com'
```

จากนั้น deploy:

```powershell
supabase functions deploy school-directory
```

อย่านำ `SUPABASE_SECRET_KEY` หรือ `SUPABASE_SERVICE_ROLE_KEY` ไปใส่ในแอปภายนอก แอปภายนอกควรได้รับเฉพาะ key ของตัวเองจาก `EDU_DIRECTORY_API_KEYS`
