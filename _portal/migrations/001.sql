-- Run as the dedicated database owner. No public/PostgREST grants.
create schema network;
revoke all on schema network from public;
create role nn_reader nologin;
grant nn_reader to current_user;
grant usage on schema network to nn_reader;
set search_path=network,pg_catalog;

create table accounts(
 id uuid primary key default gen_random_uuid(), email text unique not null check(email=lower(email)),
 name text not null, role text not null check(role in ('admin','parent','student')),
 active boolean not null default true, notifications boolean not null default true,
 created timestamptz default now()
);
create table students(
 id uuid primary key default gen_random_uuid(), name text not null, grade text, goals text,
 subjects text[] not null, duration int not null check(duration between 15 and 240),
 format text not null check(format in ('Virtual','In person')), enrolled date not null,
 active boolean not null default true, onboarded boolean default false, created timestamptz default now()
);
create table links(
 student uuid references students on delete cascade, account uuid references accounts on delete cascade,
 primary key(student,account)
);
create index by_account on links(account);
create table settings(
 singleton boolean primary key default true check(singleton),
 durations int[] default '{30,60,90}', buffer int default 0, notice int default 24, horizon int default 45
);
insert into settings default values;
create table availability(
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('weekly','override','block')),
 weekday int check(weekday between 1 and 7), day date, through date,
 start_time time, end_time time,
 check(case when kind='weekly' then weekday is not null else day is not null end),
 check(case when kind='block' then through>=day else start_time<end_time end)
);
create table bookings(
 id uuid primary key default gen_random_uuid(),student uuid not null references students on delete cascade,
 subject text not null, begins timestamptz not null, duration int not null check(duration between 15 and 240),
 format text not null check(format in ('Virtual','In person')), details text default '', note text default '',
 status text not null check(status in ('Pending','Confirmed','Cancelled','Declined','Completed','No-show')),
 version int default 0, created timestamptz default now(), updated timestamptz default now(),
 busy tstzrange not null,
 exclude using gist (busy with &&) where(status in ('Confirmed','Completed','No-show'))
);
create unique index pending_once on bookings(student,begins) where status='Pending';
create index student_time on bookings(student,begins);
create function reserve_time() returns trigger language plpgsql as $$
begin
 new.busy=tstzrange(new.begins,new.begins+make_interval(mins=>new.duration),'[)');
 new.updated=now();
 return new;
end $$;
create trigger reserve before insert or update on bookings for each row execute function reserve_time();

create table resources(
 id uuid primary key default gen_random_uuid(), title text not null, subject text not null, topic text,
 students uuid[] not null default '{}', by_subject boolean not null default false,
 url text, archived boolean default false, created timestamptz default now()
);
create table files(
 resource uuid primary key references resources on delete cascade, filename text not null,
 bytes bytea not null check(octet_length(bytes) between 1 and 8388608)
);
create table notes(
 id uuid primary key default gen_random_uuid(), student uuid not null references students on delete cascade,
 booking uuid references bookings on delete set null, title text, body text not null,
 visibility text check(visibility in ('Private','Family','Parents')) not null,
 resource uuid references resources on delete set null, archived boolean default false,
 created timestamptz default now(),updated timestamptz default now()
);
create table feedback(
 id uuid primary key default gen_random_uuid(),student uuid not null references students on delete cascade,
 author uuid not null references accounts on delete cascade,booking uuid references bookings on delete set null,
 category text,rating int check(rating between 1 and 5),body text not null,response text default '',
 status text default 'New' check(status in ('New','Reviewed','Resolved','Archived')),
 created timestamptz default now(),updated timestamptz default now()
);
create index on notes(student);
create index on feedback(student);
create table sessions(token text primary key,account uuid not null references accounts on delete cascade, expires timestamptz not null);
create table templates(kind text primary key, subject text not null, body text not null);
create table mail(
 id uuid primary key default gen_random_uuid(), event text not null, kind text not null, account uuid not null references accounts on delete cascade,
 student uuid references students on delete cascade, booking uuid references bookings on delete cascade,
 subject text not null, body text not null, status text default 'Queued', error text,
 created timestamptz default now(),attempted timestamptz,provider_id text,
 unique(event,account)
);
create index on mail(status,created);
create table invites(
 mail uuid primary key references mail on delete cascade, expires timestamptz not null, used boolean default false
);
create function actor() returns uuid language sql stable as $$
 select nullif(current_setting('network.actor',true),'')::uuid
$$;
create function member_role() returns text language sql stable security definer set search_path=pg_catalog,network as $$
 select role from accounts where id=actor() and active
$$;
create function allowed(child uuid) returns boolean language sql stable security definer set search_path=pg_catalog,network as $$
 select member_role()='admin' or (member_role() in ('parent','student') and exists(
 select from links l join students s on s.id=l.student where l.account=actor() and s.active and l.student=child))
$$;
create function assigned(ids uuid[], category text, shared boolean) returns boolean language sql stable security definer set search_path=pg_catalog,network as $$
 select exists(select from students s where allowed(s.id) and (s.id=any(ids) or (shared and category=any(s.subjects))))
$$;
alter table students enable row level security;
alter table accounts enable row level security;
alter table bookings enable row level security;
alter table feedback enable row level security;
alter table resources enable row level security;
alter table files enable row level security;
alter table notes enable row level security;
alter table links enable row level security;
create policy self on accounts for select using(member_role()='admin' or (id=actor() and active));
create policy own_links on links for select using(member_role()='admin' or (account=actor() and allowed(student)));
create policy roster on students for select using(allowed(id));
create policy appointments on bookings for select using(allowed(student));
create policy correspondence on feedback for select using(member_role()='admin' or
 (member_role()='parent' and author=actor() and allowed(student)));
create policy materials on resources for select using(member_role()='admin' or
 (not archived and assigned(students,subject,by_subject)));
create policy downloads on files for select using(exists(select from resources r where r.id=resource));
create policy published on notes for select using(member_role()='admin' or
 (not archived and allowed(student) and (visibility='Family' or (visibility='Parents' and member_role()='parent'))));
grant select on students,accounts,links,bookings,notes,resources,files,feedback to nn_reader;
revoke execute on all functions in schema network from public;
grant execute on all functions in schema network to nn_reader;
-- Server-only tables have no reader policies or grants.
alter table availability enable row level security;
alter table settings enable row level security;
alter table sessions enable row level security;
alter table mail enable row level security;
alter table templates enable row level security;
alter table invites enable row level security;
