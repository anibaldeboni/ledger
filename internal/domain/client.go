package domain

// ClientAddress é o endereço estruturado e opcional de um cliente.
type ClientAddress struct {
	ZipCode      string `json:"zipCode"`
	Street       string `json:"street"`
	Number       string `json:"number"`
	Complement   string `json:"complement"`
	Neighborhood string `json:"neighborhood"`
	City         string `json:"city"`
	State        string `json:"state"`
}

// Client é um cliente cadastrado. Document e Phone são armazenados apenas com
// dígitos para busca e comparação.
type Client struct {
	ID        int64         `json:"id"`
	Name      string        `json:"name"`
	Document  string        `json:"document"`
	Phone     string        `json:"phone"`
	Address   ClientAddress `json:"address"`
	Notes     string        `json:"notes"`
	CreatedAt string        `json:"createdAt"`
	UpdatedAt string        `json:"updatedAt"`
}

const ClientNameRequiredError = "O nome do cliente é obrigatório."

// NormalizeDigits remove tudo que não for dígito ASCII de um documento ou
// telefone, mantendo a forma usada nas buscas e no banco.
func NormalizeDigits(value string) string {
	out := make([]byte, 0, len(value))
	for i := 0; i < len(value); i++ {
		if value[i] >= '0' && value[i] <= '9' {
			out = append(out, value[i])
		}
	}
	return string(out)
}
