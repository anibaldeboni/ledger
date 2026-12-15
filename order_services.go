package main

import "ledger/internal/domain"

// --- Clientes ---------------------------------------------------------------

func (s *LedgerService) ListClients() ([]domain.Client, error) {
	return s.store.ListClients()
}

func (s *LedgerService) SearchClients(query string, limit int) ([]domain.Client, error) {
	return s.store.SearchClients(query, limit)
}

func (s *LedgerService) FindClientsByDocument(document string) ([]domain.Client, error) {
	return s.store.FindClientsByDocument(document)
}

func (s *LedgerService) GetClient(id int64) (domain.Client, error) {
	return s.store.GetClient(id)
}

func (s *LedgerService) SaveClient(client domain.Client) (domain.Client, error) {
	if err := s.store.SaveClient(&client); err != nil {
		return domain.Client{}, err
	}
	return client, nil
}

func (s *LedgerService) DeleteClient(id int64) error {
	return s.store.DeleteClient(id)
}

// --- Canais de venda --------------------------------------------------------

func (s *LedgerService) ListSalesChannels() ([]domain.SalesChannel, error) {
	return s.store.ListSalesChannels()
}

func (s *LedgerService) GetDefaultSalesChannel() (domain.SalesChannel, error) {
	return s.store.GetDefaultSalesChannel()
}

// --- Meios de pagamento -----------------------------------------------------

func (s *LedgerService) ListPaymentMethods() ([]domain.PaymentMethod, error) {
	return s.store.ListPaymentMethods()
}

func (s *LedgerService) GetPaymentMethod(id int64) (domain.PaymentMethod, error) {
	return s.store.GetPaymentMethod(id)
}

func (s *LedgerService) GetDefaultPaymentMethod() (domain.PaymentMethod, error) {
	return s.store.GetDefaultPaymentMethod()
}

func (s *LedgerService) SavePaymentMethod(method domain.PaymentMethod) (domain.PaymentMethod, error) {
	if err := s.store.SavePaymentMethod(&method); err != nil {
		return domain.PaymentMethod{}, err
	}
	return method, nil
}

func (s *LedgerService) DeletePaymentMethod(id int64) error {
	return s.store.DeletePaymentMethod(id)
}

// --- Pedidos ----------------------------------------------------------------

func (s *LedgerService) GetOrderCodePrefix() (string, error) {
	return s.store.GetOrderCodePrefix()
}

func (s *LedgerService) SaveOrderCodePrefix(prefix string) (string, error) {
	return s.store.SaveOrderCodePrefix(prefix)
}

func (s *LedgerService) ListOrders() ([]domain.Order, error) {
	return s.store.ListOrders()
}

func (s *LedgerService) GetOrder(id int64) (domain.Order, error) {
	return s.store.GetOrder(id)
}

func (s *LedgerService) CalculateOrder(order domain.Order) (domain.Order, error) {
	if err := s.store.CalculateOrder(&order); err != nil {
		return domain.Order{}, err
	}
	return order, nil
}

func (s *LedgerService) SaveOrder(order domain.Order) (domain.Order, error) {
	if err := s.store.SaveOrder(&order); err != nil {
		return domain.Order{}, err
	}
	return s.store.GetOrder(order.ID)
}

func (s *LedgerService) DeleteOrder(id int64) error {
	return s.store.DeleteOrder(id)
}

func (s *LedgerService) ConfirmOrder(id int64) (domain.Order, error) {
	return s.store.ConfirmOrder(id)
}

func (s *LedgerService) RevertOrderToDraft(id int64) (domain.Order, error) {
	return s.store.RevertOrderToDraft(id)
}

func (s *LedgerService) CancelOrder(id int64, productionAction string) (domain.Order, error) {
	return s.store.CancelOrder(id, productionAction)
}

func (s *LedgerService) CompleteOrder(id int64) (domain.Order, error) {
	return s.store.CompleteOrder(id)
}
