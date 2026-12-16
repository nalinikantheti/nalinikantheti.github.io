alter table network.bookings add column replaces uuid references network.bookings(id) on delete set null;
create unique index pending_move on network.bookings(replaces) where status='Pending';
