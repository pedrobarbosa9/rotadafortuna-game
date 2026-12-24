-- AlterTable: colunas novas em vez de recriar a tabela, que deixaria os apelidos antigos no arquivo do banco.
ALTER TABLE "RoomPlayer" ADD COLUMN "isBot" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RoomPlayer" ADD COLUMN "playedByBot" BOOLEAN NOT NULL DEFAULT false;
