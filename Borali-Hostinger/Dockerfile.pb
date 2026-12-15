FROM scratch
COPY .stage/pocketbase /pocketbase
COPY .stage/migrations /pb_migrations
COPY .stage/hooks /pb_hooks
ENTRYPOINT ["/pocketbase","serve","--http=0.0.0.0:8090","--dir=/pb_data","--migrationsDir=/pb_migrations","--hooksDir=/pb_hooks","--origins=https://borali-hom.mjdigital.cloud"]
COPY 9001_hom.js /pb_migrations/9001_hom.js
