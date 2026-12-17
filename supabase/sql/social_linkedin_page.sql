-- QNu Labs LinkedIn page address used when posting by hand.
insert into public.social_settings (key, value) values ('linkedin_page_url', 'https://www.linkedin.com/company/qunu-labs-pvt-ltd/admin/page-posts/published/')
on conflict (key) do update set value = excluded.value;
