# Backup runner: the same PostgreSQL major version as the database (pg_dump must not be older than the server),
# plus aws-cli for the off-server copy.
FROM postgres:17-alpine
RUN apk add --no-cache aws-cli tzdata
COPY backup.sh restore-test.sh backup-loop.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore-test.sh /usr/local/bin/backup-loop.sh
ENV BACKUP_DIR=/backups TZ=Asia/Kabul
VOLUME ["/backups"]
ENTRYPOINT []
CMD ["/usr/local/bin/backup-loop.sh"]
