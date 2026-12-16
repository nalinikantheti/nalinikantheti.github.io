import { tx } from "./db.js";
import { now } from "./calendar.js";
export async function seed() {
  await tx(async (q) => {
    for (const [name, mail, role] of [
      ["Jamie", "jamie", "student"],
      ["Sky", "sky", "parent"],
      ["Maya", "maya", "student"],
      ["Reese", "reese", "parent"],
    ]) {
      await q(
        "insert into accounts(name,email,role) values($1,$2,$3)",
        name,
        mail + "@example.test",
        role,
      );
    }
    for (const [name, guardian, subject] of [
      ["Jamie", "Sky", "SAT & PSAT"],
      ["Maya", "Reese", "English"],
    ]) {
      const [s] = await q(
        "insert into students(name,subjects,duration,format,enrolled,onboarded) values($1,array[$2],60,'Virtual',current_date,true) returning id",
        name,
        subject,
      );
      await q(
        "insert into links select $1,id from accounts where name in ($2,$3)",
        s.id,
        name,
        guardian,
      );
      await q(
        "insert into bookings(student,subject,begins,duration,format,status) values($1,$2,$3,60,'Virtual','Completed')",
        s.id,
        subject,
        now()
          .minus({ days: name === "Jamie" ? 4 : 6 })
          .toJSDate(),
      );
      if (name === "Jamie") {
        for (const [days, status] of [
          [2, "Confirmed"],
          [4, "Pending"],
        ])
          await q(
            "insert into bookings(student,subject,begins,duration,format,status) values($1,$2,$3,60,'Virtual',$4)",
            s.id,
            subject,
            now().plus({ days }).startOf("day").plus({ hours: 16 }).toJSDate(),
            status,
          );
        await q(
          "insert into notes(student,title,body,visibility) values($1,'Factoring quadratics','You spotted the common factor on your own today. Bring one tricky example to our next session.','Family'),($1,'Planning','Tutor eyes only','Private')",
          s.id,
        );
        await q(
          "insert into feedback(student,author,category,body) select $1,id,'Scheduling','Could we try a later time next week?' from accounts where name='Sky'",
          s.id,
        );
      }
    }
    await q(
      "insert into resources(title,subject,topic,by_subject,url) values('Bluebook practice tests','SAT & PSAT','Practice',true,'https://bluebook.collegeboard.org/students/practice')",
    );
    await q(
      "insert into availability(kind,weekday,start_time,end_time) select 'weekly',d,'15:00','19:00' from generate_series(1,6) d",
    );
  });
}
