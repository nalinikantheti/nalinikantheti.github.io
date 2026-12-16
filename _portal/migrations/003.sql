create table if not exists network.inquiries (
 id uuid primary key, name text not null, email text not null, message text not null,
 created timestamptz not null default now(),
 status text not null default 'New' check(status in ('New','Contacted','Closed'))
);
alter table network.inquiries enable row level security;
