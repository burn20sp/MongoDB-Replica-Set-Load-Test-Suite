.PHONY: help setup redis seeder stress rs-status rs-detail reset-metrics clean

help: ## Mostra esta ajuda
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-22s\033[0m %s\n", $$1, $$2}'

# ─── Setup ───────────────────────────────────────────────────────────────────

setup: ## Cria banco, collections e índices no cluster externo
	@echo "📦 Executando setup do banco no cluster externo..."
	@docker compose --profile setup up --build mongo-setup
	@echo "✅ Setup concluído!"

redis: ## Sobe apenas o Redis (necessário para seeder e stress)
	@docker compose up -d redis
	@echo "✅ Redis no ar."

# ─── Apps ────────────────────────────────────────────────────────────────────

seeder: ## Popula o banco com dados (rode após 'make setup')
	@echo "🌱 Iniciando Seeder (TOTAL_DOCS=$${TOTAL_DOCS:-100000})..."
	@docker compose --profile seeder up --build seeder

stress: ## Roda o Stress Tester contra o cluster externo
	@echo "💣 Iniciando Stress Tester ($${DURATION_SECONDS:-300}s)..."
	@docker compose --profile stress up --build stress

# ─── Diagnóstico ─────────────────────────────────────────────────────────────

rs-status: ## Status resumido do replica set externo
	@MONGO_URI=$$(grep '^MONGO_URI=' .env | cut -d= -f2-); \
	docker run --rm --network host mongo:7.0 \
		mongosh "$$MONGO_URI" --quiet \
		--eval "rs.status().members.forEach(m => print('[' + m.stateStr + ']', m.name, 'health=' + m.health))"

rs-detail: ## Status detalhado: lags, optime, primário atual
	@MONGO_URI=$$(grep '^MONGO_URI=' .env | cut -d= -f2-); \
	docker run --rm --network host mongo:7.0 \
		mongosh "$$MONGO_URI" --quiet \
		--eval "const s=rs.status(); print('Set:',s.set,'| Term:',s.term); s.members.forEach(m=>{const lag=m.optimeDate?Math.round((new Date()-new Date(m.optimeDate))/1000)+'s':'N/A'; print('['+m.stateStr.padEnd(10)+']',m.name.padEnd(25),'health='+m.health,'lag='+lag);})"

# ─── Redis ────────────────────────────────────────────────────────────────────

reset-metrics: ## Limpa métricas do Redis sem reiniciar o teste
	@docker exec redis-loadtest redis-cli DEL loadtest:metrics loadtest:durations
	@echo "✅ Métricas resetadas."

# ─── Limpeza ─────────────────────────────────────────────────────────────────

clean: ## Remove containers locais e volume do Redis (NÃO toca no cluster externo)
	@echo "🗑️  Removendo containers e volume Redis..."
	@docker compose down -v
	@echo "✅ Ambiente local limpo."
